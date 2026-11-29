"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  DataTable,
  ListSearchField,
  ListToolbar,
  listCountDescription,
} from "@/components/AdminList";
import { AdminModal } from "@/components/AdminModal";
import { AdminShell } from "@/components/AdminShell";
import { RequireStaff } from "@/components/RequireStaff";
import { ApiClientError } from "@/lib/api/client";
import {
  createCustomer,
  listCustomerPurchases,
  listCustomers,
} from "@/lib/api/members";
import type {
  CustomerProductPurchase,
  CustomerSummary,
} from "@/lib/api/members";
import { useAuth } from "@/lib/auth/AuthProvider";
import { hasAllPermissions } from "@/lib/nav-permissions";

const PAGE_SIZE = 20;

export default function CustomersPage() {
  return (
    <RequireStaff>
      <CustomersInner />
    </RequireStaff>
  );
}

function CustomersInner() {
  const { session } = useAuth();
  const canCreate = hasAllPermissions(session?.permissionCodes, [
    "members.write",
  ]);
  const [rows, setRows] = useState<CustomerSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [purchaseCustomer, setPurchaseCustomer] =
    useState<CustomerSummary | null>(null);
  const [purchases, setPurchases] = useState<CustomerProductPurchase[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await listCustomers({
        q: appliedQuery || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setRows(result.items);
      setTotal(result.total);
      setHasMore(result.hasMore);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "No se pudieron cargar los clientes",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void listCustomers({
      q: appliedQuery || undefined,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((result) => {
        if (cancelled) return;
        setRows(result.items);
        setTotal(result.total);
        setHasMore(result.hasMore);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(
            err instanceof ApiClientError
              ? err.message
              : "No se pudieron cargar los clientes",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appliedQuery, page]);

  useEffect(() => {
    if (!purchaseCustomer) return;
    let cancelled = false;
    void listCustomerPurchases(purchaseCustomer.id)
      .then((result) => {
        if (!cancelled) setPurchases(result);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setFormError(
            err instanceof ApiClientError
              ? err.message
              : "No se pudieron cargar las compras",
          );
      })
      .finally(() => {
        if (!cancelled) setPurchasesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [purchaseCustomer]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    const data = new FormData(event.currentTarget);
    try {
      await createCustomer({
        name: String(data.get("name")).trim(),
        email: String(data.get("email")).trim(),
        phone: String(data.get("phone")).trim() || undefined,
        password: String(data.get("password")),
      });
      setCreateOpen(false);
      setLoading(true);
      setPage(1);
      if (page === 1) await load();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : "No se pudo crear el cliente",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      title="Clientes"
      subtitle="Contactos y compras de productos de tu tienda."
      actions={
        canCreate ? (
          <button
            className="btn"
            onClick={() => {
              setFormError(null);
              setCreateOpen(true);
            }}
          >
            + Nuevo cliente
          </button>
        ) : null
      }
    >
      <ListToolbar>
        <ListSearchField
          value={query}
          onChange={setQuery}
          onSubmit={() => {
            const nextQuery = query.trim();
            setLoading(true);
            if (appliedQuery === nextQuery && page === 1) {
              void load();
              return;
            }
            setPage(1);
            setAppliedQuery(nextQuery);
          }}
          placeholder="Nombre o email"
        />
      </ListToolbar>
      <DataTable
        description={listCountDescription(total, page, "cliente", "clientes")}
        loading={loading}
        error={error}
        isEmpty={rows.length === 0}
        emptyText="Todavía no hay clientes."
        page={page}
        hasMore={hasMore}
        onPageChange={(nextPage) => {
          setLoading(true);
          setPage(nextPage);
        }}
        header={
          <>
            <th>Nombre</th>
            <th>Email</th>
            <th>Teléfono</th>
            <th>Alta</th>
            <th />
          </>
        }
      >
        {rows.map((customer) => (
          <tr key={customer.id}>
            <td>{customer.name ?? "—"}</td>
            <td>{customer.email}</td>
            <td>{customer.phone ?? "—"}</td>
            <td>{new Date(customer.createdAt).toLocaleDateString()}</td>
            <td>
              <button
                className="btn ghost"
                onClick={() => {
                  setFormError(null);
                  setPurchases([]);
                  setPurchasesLoading(true);
                  setPurchaseCustomer(customer);
                }}
              >
                Compras
              </button>
            </td>
          </tr>
        ))}
      </DataTable>

      <AdminModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nuevo cliente"
        description="Se crea también su acceso de cliente para consultar compras."
      >
        <form className="admin-form" onSubmit={(event) => void onCreate(event)}>
          <label>
            Nombre
            <input name="name" required minLength={2} maxLength={120} />
          </label>
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Teléfono
            <input name="phone" maxLength={40} />
          </label>
          <label>
            Contraseña inicial
            <input
              name="password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
            />
          </label>
          <p className="muted small">
            Se usa para el nuevo acceso. Si ya tiene cuenta Faciliter, conserva
            su contraseña; compartí la inicial por un canal seguro.
          </p>
          {formError ? <p className="err-msg">{formError}</p> : null}
          <div className="admin-modal-actions">
            <button
              type="button"
              className="btn ghost"
              onClick={() => setCreateOpen(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button type="submit" className="btn" disabled={saving}>
              {saving ? "Guardando…" : "Crear cliente"}
            </button>
          </div>
        </form>
      </AdminModal>

      <AdminModal
        open={Boolean(purchaseCustomer)}
        onClose={() => setPurchaseCustomer(null)}
        title={`Compras de ${purchaseCustomer?.name ?? purchaseCustomer?.email ?? ""}`}
      >
        {purchasesLoading ? (
          <p>Cargando compras…</p>
        ) : purchases.length ? (
          <DataTable
            description={`${purchases.length} compras`}
            loading={false}
            error={formError}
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
                <td>Gs. {purchase.amount.toLocaleString("es-PY")}</td>
                <td>{purchase.status}</td>
                <td>{new Date(purchase.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <p>
            {formError ?? "Este cliente todavía no tiene compras de productos."}
          </p>
        )}
      </AdminModal>
    </AdminShell>
  );
}
