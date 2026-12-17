'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AccessResultBanner, AttemptsList } from '@/components/AccessResult';
import { memberFichaHref } from '@/lib/member-link';
import {
  DataTable,
  ListFilterField,
  ListToolbar,
  listCountDescription,
} from '@/components/AdminList';
import { AdminGrid, Panel } from '@/components/AdminUi';
import { DoorManualPassPanel } from '@/components/DoorManualPassPanel';
import { DoorShell, parseDoorTab } from '@/components/DoorShell';
import type { DoorTab } from '@/components/DoorShell';
import { RequireStaff } from '@/components/RequireStaff';
import { PageSkeleton } from '@/components/Skeleton';
import {
  StatusPill,
  accessResultLabel,
  accessResultTone,
} from '@/components/StatusPill';
import { VenueQr } from '@/components/VenueQr';
import {
  formatAccessChannel,
  formatAccessReason,
  formatAccessSubject,
} from '@/lib/access-labels';
import { useAccessDoor } from '@/lib/use-access-door';
import {
  createOid4VpRequest,
  getOid4VpSession,
  listAccessAttempts,
} from '@/lib/api/access';
import type {
  AccessAttemptDetail,
  AccessVerifyResult,
} from '@/lib/api/access';
import { todayBusinessDate } from '@/lib/api/payment-register';
import { ApiClientError } from '@/lib/api/client';
import { VenueQrSkeleton } from '@/components/VenueQrSkeleton';

const PAGE_SIZE = 20;
const RECENT_SIZE = 10;

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(iso));
}

/**
 * Puerta unificada: Verificar | Pase manual | Historial (CU-ACC-001/004/005).
 */
export default function PuertaPage() {
  return (
    <RequireStaff>
      <Suspense fallback={<PageSkeleton />}>
        <PuertaInner />
      </Suspense>
    </RequireStaff>
  );
}

function PuertaInner() {
  const searchParams = useSearchParams();
  const tab: DoorTab = parseDoorTab(searchParams.get('tab'));
  const today = todayBusinessDate();

  const [requestUri, setRequestUri] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<string | null>(null);
  const [result, setResult] = useState<AccessVerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [appliedFrom, setAppliedFrom] = useState(today);
  const [appliedTo, setAppliedTo] = useState(today);
  const [resultFilter, setResultFilter] = useState<
    'ALL' | 'ALLOWED' | 'DENIED'
  >('ALL');
  const [page, setPage] = useState(1);
  const [attempts, setAttempts] = useState<AccessAttemptDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [attemptsLoading, setAttemptsLoading] = useState(true);
  const [attemptsError, setAttemptsError] = useState<string | null>(null);
  const [recent, setRecent] = useState<AccessAttemptDetail[] | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);
  const doorProvider = useAccessDoor();
  const doneSessionRef = useRef<string | null>(null);
  const verifyStartedRef = useRef(false);

  const loadAttempts = useCallback(
    async (opts?: { silent?: boolean; pageOverride?: number }) => {
      const pageToLoad = opts?.pageOverride ?? page;
      if (!opts?.silent) {
        setAttemptsLoading(true);
      }
      try {
        const data = await listAccessAttempts({
          page: pageToLoad,
          pageSize: PAGE_SIZE,
          from: appliedFrom,
          to: appliedTo,
          result: resultFilter === 'ALL' ? undefined : resultFilter,
        });
        setAttempts(data.items);
        setTotal(data.total);
        setHasMore(data.hasMore);
        setAttemptsError(null);
        return data.items;
      } catch (err) {
        setAttemptsError(
          err instanceof ApiClientError
            ? err.message
            : 'No se pudo cargar el historial',
        );
        return null;
      } finally {
        if (!opts?.silent) {
          setAttemptsLoading(false);
        }
      }
    },
    [page, appliedFrom, appliedTo, resultFilter],
  );

  async function startRequest() {
    setBusy(true);
    setError(null);
    setResult(null);
    setSessionState(null);
    doneSessionRef.current = null;
    try {
      const res = await createOid4VpRequest();
      setRequestUri(res.requestUri);
      setSessionId(res.verificationSessionId);
    } catch (err) {
      setRequestUri(null);
      setSessionId(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'No se pudo crear el QR de puerta',
      );
    } finally {
      setBusy(false);
    }
  }

  /** Genera QR al entrar a Verificar (una vez por visita a la pestaña). */
  useEffect(() => {
    if (tab !== 'verificar') {
      verifyStartedRef.current = false;
      return;
    }
    if (doorProvider !== 'KUATIA' || verifyStartedRef.current) {
      return;
    }
    verifyStartedRef.current = true;
    void startRequest();
  }, [tab, doorProvider]);

  /** Gym ZKTeco: últimos ingresos de hoy en Verificar, refrescados por poll. */
  useEffect(() => {
    if (tab !== 'verificar' || doorProvider !== 'ZKTECO') {
      return;
    }
    let cancelled = false;
    const loadRecent = async () => {
      try {
        const data = await listAccessAttempts({
          page: 1,
          pageSize: RECENT_SIZE,
          from: today,
          to: today,
        });
        if (cancelled) return;
        setRecent(data.items);
        setRecentError(null);
      } catch (err) {
        if (cancelled) return;
        setRecentError(
          err instanceof ApiClientError
            ? err.message
            : 'No se pudieron cargar los últimos ingresos',
        );
      }
    };
    void loadRecent();
    const id = window.setInterval(() => void loadRecent(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [tab, doorProvider, today]);

  useEffect(() => {
    if (tab !== 'historial') {
      return;
    }
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await loadAttempts();
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, loadAttempts]);

  /** Poll de sesión OID4VP hasta done/error. */
  useEffect(() => {
    if (!sessionId || doneSessionRef.current === sessionId) {
      return;
    }
    const id = window.setInterval(() => {
      void (async () => {
        try {
          const res = await getOid4VpSession(sessionId);
          setSessionState(res.state);
          if (res.status === 'pending') {
            return;
          }
          doneSessionRef.current = sessionId;
          if (res.status === 'done') {
            setResult(res.result);
            setPage(1);
            await loadAttempts({ silent: true, pageOverride: 1 });
          } else {
            setError(`Presentación fallida (${res.reasonCode})`);
          }
        } catch (err) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : 'Error al consultar la sesión OID4VP',
          );
        }
      })();
    }, 2000);
    return () => window.clearInterval(id);
  }, [sessionId, loadAttempts]);

  function onFilter(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedFrom(from);
    setAppliedTo(to);
  }

  function refreshHistorial() {
    setPage(1);
    void loadAttempts({ silent: true, pageOverride: 1 });
  }

  return (
    <DoorShell title="Acceso puerta">
      {tab === 'verificar' && doorProvider === null ? (
        <AdminGrid className="door-dashboard">
          <Panel title="Verificar ingreso">
            <VenueQrSkeleton />
          </Panel>
        </AdminGrid>
      ) : null}

      {tab === 'verificar' && doorProvider === 'ZKTECO' ? (
        <AdminGrid className="door-dashboard">
          <Panel
            title="Este gym usa acceso ZKTeco"
            description="El socio se identifica en el aparato con su número."
          >
            <p className="muted small">
              Faciliter aplica las mismas reglas que con la app (reserva,
              deuda, multi-ingreso) y registra cada intento. Si falla el
              aparato, usá Pase manual.
            </p>
          </Panel>
          <AttemptsList
            attempts={recent ?? []}
            loading={recent === null && !recentError}
            error={recentError}
            description={`Últimos ${RECENT_SIZE} de hoy · se actualiza solo.`}
          />
        </AdminGrid>
      ) : null}

      {tab === 'verificar' && doorProvider === 'KUATIA' ? (
        <AdminGrid className="door-dashboard">
          <Panel
            title="Verificar ingreso"
            description="Mostrá este QR; escanealo con la cámara del teléfono o compartí el link de Kuatia Wallet web."
          >
            {error ? <p className="error">{error}</p> : null}
            {requestUri ? (
              <VenueQr token={requestUri} />
            ) : (
              <VenueQrSkeleton />
            )}
            <p className="muted small">
              {sessionState
                ? `Sesión: ${sessionState}`
                : 'Esperando escaneo del afiliado…'}
            </p>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void startRequest()}
            >
              {busy ? 'Generando…' : 'Nuevo QR'}
            </button>
          </Panel>

          <AccessResultBanner
            result={result}
            emptyText="Cuando un afiliado presente su credencial, verás PERMITIDO o DENEGADO acá."
          />
        </AdminGrid>
      ) : null}

      {tab === 'pase' ? (
        <DoorManualPassPanel onPassRegistered={refreshHistorial} />
      ) : null}

      {tab === 'historial' ? (
        <div className="admin-stack">
          <ListToolbar>
            <form className="toolbar-field search-form" onSubmit={onFilter}>
              <label>
                Desde
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  required
                />
              </label>
              <label>
                Hasta
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  required
                />
              </label>
              <button
                type="submit"
                className="btn ghost"
                disabled={attemptsLoading}
              >
                Aplicar
              </button>
            </form>
            <ListFilterField
              label="Resultado"
              value={resultFilter}
              onChange={(v) => {
                setPage(1);
                setResultFilter(v as 'ALL' | 'ALLOWED' | 'DENIED');
              }}
            >
              <option value="ALL">Todos</option>
              <option value="ALLOWED">ALLOWED</option>
              <option value="DENIED">DENIED</option>
            </ListFilterField>
          </ListToolbar>

          <DataTable
            title="Historial de ingresos"
            description={`${appliedFrom} → ${appliedTo} · ${listCountDescription(total, page, 'intento', 'intentos')}`}
            loading={attemptsLoading}
            error={attemptsError}
            isEmpty={attempts.length === 0}
            emptyText="Sin intentos en este filtro."
            page={page}
            hasMore={hasMore}
            onPageChange={setPage}
            header={
              <>
                <th>Resultado</th>
                <th>Quién</th>
                <th>Motivo</th>
                <th>Canal</th>
                <th>Cuándo</th>
              </>
            }
          >
            {attempts.map((a) => (
              <tr key={a.id}>
                <td>
                  <StatusPill tone={accessResultTone(a.result)}>
                    {accessResultLabel(a.result)}
                  </StatusPill>
                </td>
                <td>
                  {a.subjectStaffId ? (
                    <Link
                      href={`/dashboard/staff?roles=${encodeURIComponent(a.subjectStaffId)}`}
                    >
                      {formatAccessSubject(a)}
                    </Link>
                  ) : a.memberId ? (
                    <Link
                      href={memberFichaHref(
                        a.memberId,
                        a.memberName ?? a.memberEmail ?? '',
                      )}
                    >
                      {formatAccessSubject(a)}
                    </Link>
                  ) : (
                    formatAccessSubject(a)
                  )}
                </td>
                <td className="muted small">
                  {formatAccessReason(a.reasonCode)}
                </td>
                <td className="muted small">
                  {formatAccessChannel(a.channel, a.note)}
                </td>
                <td>{formatWhen(a.createdAt)}</td>
              </tr>
            ))}
          </DataTable>
        </div>
      ) : null}
    </DoorShell>
  );
}
