'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  DataTable,
  ListFilterField,
  ListSearchField,
  ListToolbar,
  listCountDescription,
} from '@/components/AdminList';
import { AccessLinksPanel } from '@/components/AccessLinksPanel';
import { AdminModal } from '@/components/AdminModal';
import { AdminShell } from '@/components/AdminShell';
import { DeleteRowButton } from '@/components/DeleteRowButton';
import { MemberAccountPanel } from '@/components/MemberAccountPanel';
import { MemberCreateForm } from '@/components/MemberCreateForm';
import { MemberCredentialPanel } from '@/components/MemberCredentialPanel';
import { MemberFichaPanel } from '@/components/MemberFichaPanel';
import { PersonFolderModal } from '@/components/PersonFolderModal';
import { RequireStaff } from '@/components/RequireStaff';
import { PageSkeleton } from '@/components/Skeleton';
import {
  IconAccount,
  IconCredential,
  IconEdit,
  IconFolder,
  RowActions,
  RowIconButton,
} from '@/components/RowActions';
import { StatusPill, memberStatusTone } from '@/components/StatusPill';
import { ApiClientError } from '@/lib/api/client';
import {
  deleteMember,
  listCustomerPurchases,
  listMembers,
} from '@/lib/api/members';
import type {
  CustomerProductPurchase,
  MemberContractFilter,
  MemberDetail,
  MemberStatus,
} from '@/lib/api/members';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatMemberStatus } from '@/lib/member-labels';
import { hasAllPermissions } from '@/lib/nav-permissions';
import { useAccessDoor } from '@/lib/use-access-door';
import { usePlatformModules } from '@/lib/use-platform-modules';

const PAGE_SIZE = 20;

const STATUS_OPTIONS: { value: MemberStatus | ''; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'ACTIVE', label: 'Activo' },
  { value: 'SUSPENDED', label: 'Suspendido' },
  { value: 'INACTIVE', label: 'Inactivo' },
];

const CONTRACT_OPTIONS: { value: MemberContractFilter | ''; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'CURRENT', label: 'Con contrato vigente' },
  { value: 'NONE', label: 'Sin contrato vigente' },
];

export default function AfiliadosPage() {
  return (
    <RequireStaff>
      <Suspense fallback={<PageSkeleton />}>
        <AfiliadosInner />
      </Suspense>
    </RequireStaff>
  );
}

function AfiliadosInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session } = useAuth();
  const platformModules = usePlatformModules(session?.tenantId);
  const hasClub = platformModules?.includes('club') ?? false;
  const hasEcommerce = platformModules?.includes('ecommerce') ?? false;
  const entityLabel = hasClub && hasEcommerce ? 'persona' : hasEcommerce ? 'cliente' : 'afiliado';
  const entityPlural = hasClub && hasEcommerce ? 'personas' : hasEcommerce ? 'clientes' : 'afiliados';
  const entityLabelCapitalized = `${entityLabel[0].toUpperCase()}${entityLabel.slice(1)}`;
  const canCreate = hasAllPermissions(session?.permissionCodes, ['members.write']);
  const canDelete = hasAllPermissions(session?.permissionCodes, ['members.deactivate']);
  const canImport = hasAllPermissions(session?.permissionCodes, [
    'members.import',
    'members.write',
  ]);
  const fichaId = searchParams.get('ficha')?.trim() || null;
  const cuentaId = searchParams.get('cuenta')?.trim() || null;
  const credencialId = searchParams.get('credencial')?.trim() || null;
  const carpetaId = searchParams.get('carpeta')?.trim() || null;
  const doorProvider = useAccessDoor(hasClub);
  const createOpen =
    searchParams.get('nuevo') === '1' &&
    !fichaId &&
    !cuentaId &&
    !credencialId &&
    !carpetaId;

  const [rows, setRows] = useState<MemberDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [status, setStatus] = useState<MemberStatus | ''>('');
  const [contract, setContract] = useState<MemberContractFilter | ''>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flashOk, setFlashOk] = useState<string | null>(null);
  const [flashError, setFlashError] = useState<string | null>(null);
  const [purchaseMember, setPurchaseMember] = useState<MemberDetail | null>(null);
  const [purchases, setPurchases] = useState<CustomerProductPurchase[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listMembers({
        q: appliedQuery || undefined,
        status: (status as MemberStatus) || undefined,
        contract: (contract as MemberContractFilter) || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setRows(data.items);
      setTotal(data.total);
      setHasMore(data.hasMore);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudieron cargar los afiliados',
      );
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, status, contract, page]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!purchaseMember) return;
    let cancelled = false;
    void listCustomerPurchases(purchaseMember.id)
      .then((result) => {
        if (!cancelled) setPurchases(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPurchaseError(
            err instanceof ApiClientError
              ? err.message
              : 'No se pudieron cargar las compras',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPurchasesLoading(false);
      });
    return () => { cancelled = true; };
  }, [purchaseMember]);

  function closeModals() {
    router.replace('/dashboard/afiliados', { scroll: false });
  }

  function openCreate() {
    setFlashOk(null);
    router.replace('/dashboard/afiliados?nuevo=1', { scroll: false });
  }

  function openFicha(id: string) {
    setFlashOk(null);
    router.replace(`/dashboard/afiliados?ficha=${encodeURIComponent(id)}`, {
      scroll: false,
    });
  }

  function openCuenta(id: string) {
    setFlashOk(null);
    router.replace(`/dashboard/afiliados?cuenta=${encodeURIComponent(id)}`, {
      scroll: false,
    });
  }

  function openCredencial(id: string) {
    setFlashOk(null);
    router.replace(`/dashboard/afiliados?credencial=${encodeURIComponent(id)}`, {
      scroll: false,
    });
  }

  function openCarpeta(id: string) {
    setFlashOk(null);
    router.replace(`/dashboard/afiliados?carpeta=${encodeURIComponent(id)}`, {
      scroll: false,
    });
  }

  return (
    <AdminShell
      title={hasClub && hasEcommerce ? 'Personas' : hasEcommerce ? 'Clientes' : 'Afiliados'}
      actions={
        <div className="page-head-actions">
          {hasClub && canImport ? (
            <Link href="/dashboard/afiliados/importar" className="btn ghost">
              Importar
            </Link>
          ) : null}
          {canCreate ? (
            <button type="button" className="btn" onClick={openCreate}>
              + {hasEcommerce && !hasClub ? 'Nuevo cliente' : 'Nuevo'}
            </button>
          ) : null}
        </div>
      }
    >
      <ListToolbar>
        <ListSearchField
          value={query}
          onChange={setQuery}
          onSubmit={() => {
            setPage(1);
            setAppliedQuery(query.trim());
          }}
          placeholder={hasClub ? 'Nombre, email o doc' : 'Nombre o email'}
        />
        <ListFilterField
          label="Estado"
          value={status}
          onChange={(v) => {
            setStatus(v as MemberStatus | '');
            setPage(1);
          }}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </ListFilterField>
        {hasClub ? (
          <ListFilterField
            label="Contrato"
            value={contract}
            onChange={(v) => {
              setContract(v as MemberContractFilter | '');
              setPage(1);
            }}
          >
            {CONTRACT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </ListFilterField>
        ) : null}
      </ListToolbar>

      {flashOk ? <p className="ok-msg">{flashOk}</p> : null}
      {flashError ? <p className="err-msg">{flashError}</p> : null}

      <DataTable
        description={listCountDescription(total, page, entityLabel, entityPlural)}
        loading={loading}
        error={error}
        isEmpty={rows.length === 0}
        emptyText={`No hay ${entityPlural} con ese filtro.`}
        page={page}
        hasMore={hasMore}
        onPageChange={setPage}
        header={
          <>
            <th>Nombre</th>
            <th>Email</th>
            {hasClub ? <th>Documento</th> : null}
            <th>Estado</th>
            {hasClub ? <th>Último ingreso</th> : null}
            <th />
          </>
        }
      >
        {rows.map((m) => (
          <tr key={m.id}>
            <td>{m.name ?? '—'}</td>
            <td>{m.email}</td>
            {hasClub ? <td>{m.document ?? '—'}</td> : null}
            <td>
              <StatusPill tone={memberStatusTone(m.status)}>
                {formatMemberStatus(m.status)}
              </StatusPill>
            </td>
            {hasClub ? (
              <td className="muted small">
                {m.lastAccessAt
                  ? new Date(m.lastAccessAt).toLocaleDateString('es-AR')
                  : 'Nunca'}
              </td>
            ) : null}
            <td>
              <RowActions>
                <RowIconButton label="Ficha" onClick={() => openFicha(m.id)}>
                  <IconEdit />
                </RowIconButton>
                {hasClub ? (
                  <>
                    <RowIconButton label="Estado de cuenta" onClick={() => openCuenta(m.id)}>
                      <IconAccount />
                    </RowIconButton>
                    <RowIconButton
                      label={doorProvider === 'ZKTECO' ? 'Acceso ZKTeco' : 'Credencial de acceso'}
                      onClick={() => openCredencial(m.id)}
                    >
                      <IconCredential />
                    </RowIconButton>
                    <RowIconButton label="Carpeta" onClick={() => openCarpeta(m.id)}>
                      <IconFolder />
                    </RowIconButton>
                  </>
                ) : null}
                {hasEcommerce ? (
                  <RowIconButton
                    label="Compras"
                    onClick={() => {
                      setPurchaseError(null);
                      setPurchases([]);
                      setPurchasesLoading(true);
                      setPurchaseMember(m);
                    }}
                  >
                    <IconAccount />
                  </RowIconButton>
                ) : null}
                <DeleteRowButton
                  hidden={!canDelete}
                  dialogTitle={`Eliminar ${entityLabel}?`}
                  description={`Se eliminará en físico a ${m.name?.trim() || m.email} solo si no tiene historial; con compras, pagos u otra actividad, la API bloqueará el borrado y habrá que darlo de baja.`}
                  onDelete={() => deleteMember(m.id)}
                  onSuccess={() => {
                    setFlashOk(`Eliminado: ${m.name?.trim() || m.email}`);
                    void load();
                  }}
                  onError={(err) => setFlashError(err.message)}
                />
              </RowActions>
            </td>
          </tr>
        ))}
      </DataTable>

      <AdminModal
        open={createOpen}
        onClose={closeModals}
        title={`Nuevo ${entityLabel}`}
        description="Alta rápida."
      >
        <MemberCreateForm
          mode={hasClub ? 'member' : 'customer'}
          onCancel={closeModals}
          onSuccess={(created) => {
            setFlashOk(
              `${entityLabelCapitalized} creado: ${created.name?.trim() || created.email}`,
            );
            closeModals();
            if (page === 1) {
              void load();
            } else {
              setPage(1);
            }
          }}
        />
      </AdminModal>

      <AdminModal
        open={Boolean(fichaId)}
        onClose={closeModals}
        title={`Ficha del ${entityLabel}`}
        description="Datos y estado ACTIVE / SUSPENDED / INACTIVE."
        size="comfortable"
      >
        {fichaId ? (
          <MemberFichaPanel
            key={fichaId}
            memberId={fichaId}
            mode={hasClub ? 'member' : 'customer'}
            onCancel={closeModals}
            onSaved={(m) => {
              setFlashOk(
                `${entityLabelCapitalized} actualizado: ${m.name?.trim() || m.email}`,
              );
              void load();
            }}
          />
        ) : null}
      </AdminModal>

      <AdminModal
        open={hasClub && Boolean(cuentaId)}
        onClose={closeModals}
        title="Estado de cuenta"
        description="Contrato activo y reservas."
        size="wide"
      >
        {hasClub && cuentaId ? (
          <MemberAccountPanel key={cuentaId} memberId={cuentaId} />
        ) : null}
      </AdminModal>

      <AdminModal
        open={hasClub && Boolean(credencialId)}
        onClose={closeModals}
        title={
          doorProvider === 'ZKTECO' ? 'Acceso ZKTeco' : 'Credencial de acceso'
        }
        description={
          doorProvider === 'ZKTECO'
            ? 'Número con el que se identifica en el aparato ZKTeco.'
            : 'Offer OID4VCI para molinete.'
        }
        size="comfortable"
      >
        {hasClub && credencialId && doorProvider === 'ZKTECO' ? (
          <AccessLinksPanel
            key={credencialId}
            kind="member"
            subjectId={credencialId}
          />
        ) : null}
        {hasClub && credencialId && doorProvider === 'KUATIA' ? (
          <MemberCredentialPanel key={credencialId} memberId={credencialId} />
        ) : null}
      </AdminModal>

      <AdminModal
        open={hasClub && Boolean(carpetaId)}
        onClose={closeModals}
        title="Carpeta"
        description="Notas y archivos (PDF o imagen). Las etiquetas las define el gym."
        size="comfortable"
      >
        {hasClub && carpetaId ? (
          <PersonFolderModal key={carpetaId} kind="member" ownerId={carpetaId} />
        ) : null}
      </AdminModal>

      <AdminModal
        open={Boolean(purchaseMember)}
        onClose={() => setPurchaseMember(null)}
        title={`Compras de ${purchaseMember?.name ?? purchaseMember?.email ?? ''}`}
      >
        {purchasesLoading ? (
          <p>Cargando compras…</p>
        ) : purchases.length ? (
          <DataTable
            description={`${purchases.length} compras`}
            loading={false}
            error={purchaseError}
            isEmpty={false}
            header={
              <>
                <th>Producto</th>
                <th>Cantidad</th>
                <th>Importe</th>
                <th>Estado</th>
                <th>Fecha</th>
              </>
            }
          >
            {purchases.map((purchase) => (
              <tr key={purchase.id}>
                <td>{purchase.productName}</td>
                <td>{purchase.quantity}</td>
                <td>Gs. {purchase.amount.toLocaleString('es-PY')}</td>
                <td>{purchase.status}</td>
                <td>{new Date(purchase.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <p>{purchaseError ?? 'Este cliente todavía no tiene compras de productos.'}</p>
        )}
      </AdminModal>
    </AdminShell>
  );
}
