'use client';

import { useEffect, useState } from 'react';
import {
  DataTable,
  ListToolbar,
  listCountDescription,
} from '@/components/AdminList';
import { AdminShell } from '@/components/AdminShell';
import { RequireStaff } from '@/components/RequireStaff';
import { ApiClientError } from '@/lib/api/client';
import { getPlatformActivity } from '@/lib/api/tenants';
import type { PlatformActivityRow } from '@/lib/api/tenants';

const SURFACE_LABEL: Record<PlatformActivityRow['surface'], string> = {
  DASHBOARD: 'Panel',
  PORTAL: 'Portal',
  PUBLIC_WEB: 'Web pública',
};

const ACTOR_LABEL: Record<PlatformActivityRow['actor'], string> = {
  STAFF: 'Staff',
  MEMBER: 'Afiliado',
  ANON: 'Anónimo',
};

/**
 * Actividad de la API por organización (solo staff de plataforma).
 *
 * @remarks Contadores diarios por superficie y actor; sin IP ni URL.
 * `PUBLIC_WEB` cuenta peticiones de la SSR, no visitantes.
 */
export default function PlatformActivityPage() {
  return (
    <RequireStaff>
      <ActivityInner />
    </RequireStaff>
  );
}

function ActivityInner() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<PlatformActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const data = await getPlatformActivity({
          from: from || undefined,
          to: to || undefined,
        });
        if (!cancelled) {
          setRows(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRows([]);
          setError(
            err instanceof ApiClientError
              ? err.message
              : 'No se pudo cargar la actividad',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  return (
    <AdminShell
      title="Actividad"
      subtitle="Peticiones a la API por organización, superficie y actor."
    >
      <ListToolbar hint="Sin fechas: últimos 30 días. La web pública cuenta peticiones del servidor (SSR), no visitantes.">
        <label className="toolbar-field">
          Desde
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="Desde"
          />
        </label>
        <label className="toolbar-field">
          Hasta
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="Hasta"
          />
        </label>
      </ListToolbar>

      <DataTable
        title="Actividad"
        description={listCountDescription(rows.length, 1, 'fila', 'filas')}
        loading={loading}
        error={error}
        isEmpty={rows.length === 0}
        emptyText="Sin actividad en el rango."
        paginate={false}
        header={
          <>
            <th>Día</th>
            <th>Organización</th>
            <th>Superficie</th>
            <th>Actor</th>
            <th>Peticiones</th>
          </>
        }
      >
        {rows.map((row) => (
          <tr key={`${row.tenantId}|${row.day}|${row.surface}|${row.actor}`}>
            <td>{row.day}</td>
            <td>{row.tenantName}</td>
            <td>{SURFACE_LABEL[row.surface]}</td>
            <td>{ACTOR_LABEL[row.actor]}</td>
            <td>{row.requests}</td>
          </tr>
        ))}
      </DataTable>
    </AdminShell>
  );
}
