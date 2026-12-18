'use client';

import { useState } from 'react';
import { Panel } from '@/components/AdminUi';
import { Skeleton } from '@/components/Skeleton';
import { formatMoney } from '@/lib/cash-labels';
import {
  REPORT_SERIES_GRANULARITIES,
  type ReportSeriesBucket,
  type ReportSeriesGranularity,
  type ReportsSeries,
} from '@/lib/api/reports';

const GRANULARITY_LABEL: Record<ReportSeriesGranularity, string> = {
  day: 'Día',
  week: 'Semana',
  month: 'Mes',
  year: 'Año',
};

function bucketLabel(bucket: string, granularity: ReportSeriesGranularity): string {
  if (granularity === 'year') {
    return bucket;
  }
  if (granularity === 'month') {
    const [y, m] = bucket.split('-');
    return new Date(Date.UTC(Number(y), Number(m) - 1, 1)).toLocaleDateString(
      'es-AR',
      { month: 'short', year: '2-digit', timeZone: 'UTC' },
    );
  }
  const [, m, d] = bucket.split('-');
  return `${d}/${m}`;
}

/**
 * Barras por balde (día / semana / mes / año). Sin librería: div con altura %.
 *
 * @remarks Cada barra es un botón enfocable; el detalle se lee siempre abajo,
 * no en un tooltip que se sale del panel en móvil.
 */
export function ReportsSeriesChart({
  series,
  granularity,
  loading,
  error,
  onGranularityChange,
}: {
  series: ReportsSeries | null;
  granularity: ReportSeriesGranularity;
  loading: boolean;
  error: string | null;
  onGranularityChange: (next: ReportSeriesGranularity) => void;
}) {
  // La selección es por clave de balde, no por índice: cambiar el rango o la
  // granularidad no deja apuntando a un bucket que ya no existe.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const buckets = series?.buckets ?? [];
  const max = Math.max(...buckets.map((b) => b.income), 0);
  const empty = buckets.every((b) => b.income === 0 && b.refunded === 0);
  const active: ReportSeriesBucket | undefined =
    buckets.find((b) => b.bucket === selectedKey) ?? buckets.at(-1);
  // No entran más de ~12 etiquetas: se saltea de a una y siempre se muestra la última.
  const labelStep = Math.max(1, Math.ceil(buckets.length / 12));

  return (
    <Panel
      title="Comparativa"
      description={`Ingresos por ${GRANULARITY_LABEL[granularity].toLowerCase()} · ${series ? `${series.from} → ${series.to}` : 'período actual'}`}
    >
      <div className="cash-tabs" role="tablist" aria-label="Agrupar por">
        {REPORT_SERIES_GRANULARITIES.map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={granularity === option}
            className={granularity === option ? 'active' : undefined}
            onClick={() => onGranularityChange(option)}
          >
            {GRANULARITY_LABEL[option]}
          </button>
        ))}
      </div>

      {error ? <p className="error">{error}</p> : null}
      {loading && !series ? <Skeleton style={{ height: '11rem' }} /> : null}

      {buckets.length > 0 && !error && empty ? (
        <p className="muted small">Sin movimientos en el período.</p>
      ) : null}

      {buckets.length > 0 && !error && !empty ? (
        <>
          <div className="report-chart-scroll">
            <div className="report-bars" role="group" aria-label="Ingresos por balde">
              {buckets.map((bucket, index) => (
                <button
                  key={bucket.bucket}
                  type="button"
                  className={`report-bar${bucket.bucket === active?.bucket ? ' active' : ''}`}
                  aria-label={`${bucketLabel(bucket.bucket, granularity)}: ingresos ${formatMoney(bucket.income)}, devoluciones ${formatMoney(bucket.refunded)}, neto ${formatMoney(bucket.net)}`}
                  aria-pressed={bucket.bucket === active?.bucket}
                  onClick={() => setSelectedKey(bucket.bucket)}
                >
                  <span
                    className="report-bar-fill"
                    style={{
                      height: max > 0 ? `${Math.round((bucket.income / max) * 100)}%` : '0%',
                    }}
                  />
                  <span className="report-bar-label" aria-hidden="true">
                    {index % labelStep === 0 || index === buckets.length - 1
                      ? bucketLabel(bucket.bucket, granularity)
                      : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {active ? (
            <p className="muted small report-chart-detail">
              {bucketLabel(active.bucket, granularity)} · Ingresos{' '}
              {formatMoney(active.income)} · Devoluciones{' '}
              {formatMoney(active.refunded)} · Neto {formatMoney(active.net)}
            </p>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
