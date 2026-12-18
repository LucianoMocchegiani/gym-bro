'use client';

import { useEffect, useState } from 'react';
import { Panel } from '@/components/AdminUi';
import { SkeletonPanel } from '@/components/Skeleton';
import { ApiClientError } from '@/lib/api/client';
import { getAiUsage, type AiUsage } from '@/lib/api/reports';
import { currentBusinessMonthRange, summarizeAiUsage } from '@/lib/ai-usage.mjs';
import { todayBusinessDate } from '@/lib/api/payment-register';

const number = new Intl.NumberFormat('es-AR');
const outcomes = { ok: 'Completada', aborted: 'Interrumpida', error: 'Error' };

export function AiUsagePanel() {
  const [data, setData] = useState<AiUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const range = currentBusinessMonthRange(todayBusinessDate());
    void getAiUsage(
      new Date(range.from).toISOString(),
      new Date(range.to).toISOString(),
    )
      .then((usage) => {
        if (!cancelled) {
          setData(usage);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError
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
      <Panel title="Uso de IA" description="Mes calendario actual · hora Argentina">
        <p className="error">{error}</p>
      </Panel>
    );
  }
  if (!data) return <SkeletonPanel lines={4} />;

  const summary = summarizeAiUsage(data.items);
  const totalTokens = summary.inputTokens + summary.outputTokens;

  return (
    <Panel
      title="Uso de IA"
      description="Consumo del mes calendario actual · hora Argentina"
    >
      <div className="stat-row">
        <div className="stat-card">
          <p className="muted small">Tokens registrados</p>
          <p className="stat-value">
            {summary.incomplete ? '≥ ' : ''}{number.format(totalTokens)}
          </p>
          <p className="muted small">
            Entrada {number.format(summary.inputTokens)} · salida{' '}
            {number.format(summary.outputTokens)}
          </p>
        </div>
        <div className="stat-card">
          <p className="muted small">Interacciones</p>
          <p className="stat-value">{number.format(summary.turns)}</p>
          <p className="muted small">Llamadas al modelo</p>
        </div>
        <div className="stat-card">
          <p className="muted small">Tiempo acumulado</p>
          <p className="stat-value">
            {number.format(Math.round(summary.durationMs / 1000))} s
          </p>
          <p className="muted small">Duración de las llamadas</p>
        </div>
      </div>
      {summary.incomplete ? (
        <p className="muted small">
          Algunas llamadas no informaron tokens; el total mostrado puede ser parcial.
        </p>
      ) : null}
      {data.items.length ? (
        <ul className="plain-list">
          {data.items.map((item) => (
            <li key={`${item.model}-${item.outcome}`}>
              <strong>{item.model}</strong> · {outcomes[item.outcome]} ·{' '}
              {number.format(item.turns)} llamadas ·{' '}
              {number.format((item.inputTokens ?? 0) + (item.outputTokens ?? 0))}{' '}
              tokens
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Todavía no hay consumo registrado en este mes.</p>
      )}
      <p className="muted small">
        El límite configurado y el saldo disponible todavía no se exponen en esta pantalla.
      </p>
    </Panel>
  );
}
