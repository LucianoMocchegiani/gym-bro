/**
 * Reportes mínimos (E11) — ingresos $ + snapshot comercial.
 *
 * Movimientos: misma fila que caja (cobro o devolución por cart).
 */

import { apiRequest } from '@/lib/api/client';
import type { LedgerMovementRow } from '@/lib/api/ledger';

export type ReportTransactionRow = LedgerMovementRow;

export type ReportsSummary = {
  from: string;
  to: string;
  timezone: 'America/Argentina/Buenos_Aires';
  members: {
    active: number;
    suspended: number;
    inactive: number;
    activeWithoutActiveContract: number;
  };
  contracts: {
    active: number;
    expired: number;
    cancelled: number;
    refunded: number;
  };
  income: {
    totalApproved: number;
    totalRefunded: number;
    /** Descuentos otorgados en Caja (lista − cobrado). Ausente en APIs viejas. */
    totalDiscounts?: number;
    byMethod: {
      CASH: number;
      MP: number;
      /** Ausente en APIs viejas. */
      TRANSFER?: number;
    };
    transactions: ReportTransactionRow[];
    transactionCount: number;
  };
};

export const REPORT_SERIES_GRANULARITIES = ['day', 'week', 'month', 'year'] as const;

export type ReportSeriesGranularity = (typeof REPORT_SERIES_GRANULARITIES)[number];

export type ReportSeriesBucket = {
  bucket: string;
  income: number;
  refunded: number;
  net: number;
};

export type ReportsSeries = {
  from: string;
  to: string;
  timezone: 'America/Argentina/Buenos_Aires';
  granularity: ReportSeriesGranularity;
  buckets: ReportSeriesBucket[];
};

/**
 * Serie en baldes (misma fuente y filtro que `summary`: la suma cierra).
 */
export function getReportsSeries(input: {
  from?: string;
  to?: string;
  granularity: ReportSeriesGranularity;
  memberId?: string;
}): Promise<ReportsSeries> {
  const params = new URLSearchParams();
  params.set('granularity', input.granularity);
  if (input.from) {
    params.set('from', input.from);
  }
  if (input.to) {
    params.set('to', input.to);
  }
  if (input.memberId) {
    params.set('memberId', input.memberId);
  }
  return apiRequest<ReportsSeries>(`/reports/series?${params.toString()}`);
}

/**
 * Resumen de reportes. Default API: mes calendario actual (BA).
 */
export function getReportsSummary(input?: {
  from?: string;
  to?: string;
  memberId?: string;
}): Promise<ReportsSummary> {
  const params = new URLSearchParams();
  if (input?.from) {
    params.set('from', input.from);
  }
  if (input?.to) {
    params.set('to', input.to);
  }
  if (input?.memberId) {
    params.set('memberId', input.memberId);
  }
  const q = params.toString();
  return apiRequest<ReportsSummary>(
    `/reports/summary${q ? `?${q}` : ''}`,
  );
}
