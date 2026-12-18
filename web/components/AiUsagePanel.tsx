'use client';

import { useEffect, useState } from 'react';
import { Panel } from '@/components/AdminUi';
import { SkeletonPanel } from '@/components/Skeleton';
import { AgentRuntimeError, getAiQuotaStatus, type AiQuotaStatus } from '@/lib/api/agent-runtime-chat';

const number = new Intl.NumberFormat('es-AR');
const periodLabel = { daily: 'diaria', weekly: 'semanal', monthly: 'mensual' } as const;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Cuota de IA del gym: la calcula Agent Runtime con la sesión del usuario. */
export function AiUsagePanel() {
  const [data, setData] = useState<AiQuotaStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getAiQuotaStatus()
      .then((status) => {
        if (!cancelled) {
          setData(status);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof AgentRuntimeError
              ? err.message
              : 'No se pudo cargar el uso de IA.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <Panel title="Uso de IA">
        <p className="error">{error}</p>
      </Panel>
    );
  }
  if (!data) return <SkeletonPanel lines={4} />;

  const unlimited = data.tokenLimit === null;

  return (
    <Panel
      title="Uso de IA"
      description={`Cuota ${periodLabel[data.period]} · se renueva el ${formatDate(data.renewsAt)}`}
    >
      <div className="stat-row">
        <Panel className="stat-card">
          <p className="muted small">Consumido este período</p>
          <p className="stat-value">{number.format(data.usedTokens)}</p>
          <p className="muted small">
            {data.reservedTokens > 0
              ? `En curso ${number.format(data.reservedTokens)}`
              : 'Tokens registrados'}
          </p>
        </Panel>
        <Panel className="stat-card">
          <p className="muted small">Límite del plan</p>
          <p className="stat-value">
            {unlimited ? 'Sin límite' : number.format(data.tokenLimit ?? 0)}
          </p>
          <p className="muted small">Tokens incluidos</p>
        </Panel>
        <Panel className="stat-card">
          <p className="muted small">Disponible</p>
          <p className="stat-value">
            {unlimited ? '—' : number.format(data.remainingTokens ?? 0)}
          </p>
          <p className="muted small">Tokens restantes</p>
        </Panel>
      </div>
      <p className="muted small">
        {data.lastUpdatedAt
          ? `Último uso registrado el ${formatDate(data.lastUpdatedAt)}.`
          : 'Todavía no hay uso registrado en este período.'}
      </p>
    </Panel>
  );
}
