'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { RequireStaff } from '@/components/RequireStaff';
import { ApiClientError, apiRequest } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';

type PlatformPlan = {
  id: string;
  name: string;
  active: boolean;
  modules: string[];
  aiQuotaTokenLimit: number | null;
};

export default function PlatformPlansPage() {
  return (
    <RequireStaff>
      <PlansInner />
    </RequireStaff>
  );
}

function PlansInner() {
  const { session } = useAuth();
  const [plans, setPlans] = useState<PlatformPlan[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const canWrite = Boolean(session?.permissionCodes?.includes('platform.tenants.write'));

  useEffect(() => {
    let current = true;
    apiRequest<PlatformPlan[]>('/platform-plans')
      .then((data) => { if (current) setPlans(data); })
      .catch((err: unknown) => {
        if (current) setError(err instanceof ApiClientError ? err.message : 'No se pudieron cargar los planes');
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>, plan: PlatformPlan) {
    event.preventDefault();
    const modules = (drafts[plan.id] ?? plan.modules.join(',')).split(',').map((module) => module.trim()).filter(Boolean);
    if (!modules.length) {
      setError('Cada plan debe tener al menos un módulo.');
      return;
    }
    const quotaText = quotaDrafts[plan.id] ?? String(plan.aiQuotaTokenLimit ?? '');
    const aiQuotaTokenLimit = quotaText === '' ? null : Number(quotaText);
    if (aiQuotaTokenLimit !== null && (!Number.isSafeInteger(aiQuotaTokenLimit) || aiQuotaTokenLimit < 0 || aiQuotaTokenLimit > 2_147_483_647)) {
      setError('El límite debe ser un número entero entre 0 y 2.147.483.647 tokens.');
      return;
    }
    setSavingId(plan.id);
    setError(null);
    setSuccess(null);
    try {
      const result = await apiRequest<{ packId: string; modules: string[]; aiQuotaTokenLimit: number | null }>(
        `/platform-plans/${plan.id}/modules`,
        { method: 'PATCH', body: { modules, aiQuotaTokenLimit } },
      );
      setPlans((current) => current.map((item) => item.id === plan.id ? { ...item, modules: result.modules, aiQuotaTokenLimit: result.aiQuotaTokenLimit } : item));
      setDrafts((current) => ({ ...current, [plan.id]: result.modules.join(', ') }));
      setQuotaDrafts((current) => ({ ...current, [plan.id]: String(result.aiQuotaTokenLimit ?? '') }));
      setSuccess(`Configuración guardada para ${plan.name}.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'No se pudo guardar la configuración del plan.');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <AdminShell title="Planes de la plataforma" subtitle="Asigná módulos a los planes de Faciliter; el plan se crea o edita desde Packs.">
      <p className="muted">Usá claves separadas por comas (por ejemplo: club, ecommerce). El límite mensual de IA se comparte entre los usuarios del tenant; dejalo vacío para no limitar.</p>
      <p className="warn" role="note">Asigná los módulos antes de ofrecer un plan nuevo desde Packs.</p>
      {/* shortcut: Packs puede vender un plan activo antes de asignar módulos, bloquear checkout antes de lanzar nuevas ofertas. */}
      {error ? <p className="err-msg" role="alert">{error}</p> : null}
      {success ? <p className="ok-msg" role="status">{success}</p> : null}
      {loading ? <p className="muted">Cargando planes…</p> : plans.length === 0 ? <p className="muted">No hay planes de plataforma.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Plan</th><th>Estado</th><th>Módulos y límite de IA</th><th /></tr></thead>
            <tbody>{plans.map((plan) => (
              <tr key={plan.id}>
                <td>{plan.name}</td>
                <td>{plan.active ? 'Activo' : 'Inactivo'}</td>
                <td colSpan={2}>
                  <form onSubmit={(event) => void save(event, plan)}>
                    <label>
                      <span className="sr-only">Módulos de {plan.name}</span>
                      <input
                        value={drafts[plan.id] ?? plan.modules.join(', ')}
                        onChange={(event) => setDrafts((current) => ({ ...current, [plan.id]: event.target.value }))}
                        disabled={!canWrite || savingId === plan.id}
                        aria-label={`Módulos de ${plan.name}`}
                      />
                    </label>{' '}
                    <label>
                      <span className="sr-only">Límite mensual de tokens IA de {plan.name}</span>
                      <input
                        type="number"
                        min="0"
                        max="2147483647"
                        step="1"
                        value={quotaDrafts[plan.id] ?? String(plan.aiQuotaTokenLimit ?? '')}
                        onChange={(event) => setQuotaDrafts((current) => ({ ...current, [plan.id]: event.target.value }))}
                        disabled={!canWrite || savingId === plan.id}
                        aria-label={`Límite mensual de tokens IA de ${plan.name}`}
                        placeholder="Sin límite"
                      />
                    </label>{' '}
                    <button className="btn btn-small" type="submit" disabled={!canWrite || savingId === plan.id}>
                      {savingId === plan.id ? 'Guardando…' : 'Guardar'}
                    </button>
                  </form>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!canWrite ? <p className="muted">Tu rol permite ver los planes, pero no modificar sus módulos.</p> : null}
    </AdminShell>
  );
}
