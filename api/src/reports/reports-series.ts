import { BadRequestException } from '@nestjs/common';
import { CashMovementKind } from '@prisma/client';

export const REPORT_SERIES_GRANULARITIES = [
  'day',
  'week',
  'month',
  'year',
] as const;

export type ReportSeriesGranularity =
  (typeof REPORT_SERIES_GRANULARITIES)[number];

/** Tope de baldes por request (1 año en `day` ≈ 366 entra). */
export const REPORT_SERIES_MAX_BUCKETS = 400;

export type ReportSeriesBucket = {
  bucket: string;
  income: number;
  refunded: number;
  net: number;
};

const DAY_MS = 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Clave de balde de un día de negocio (UTC midnight). La semana empieza lunes. */
export function seriesBucketKey(
  date: Date,
  granularity: ReportSeriesGranularity,
): string {
  const y = date.getUTCFullYear();
  const m = pad2(date.getUTCMonth() + 1);
  const d = pad2(date.getUTCDate());
  if (granularity === 'year') {
    return String(y);
  }
  if (granularity === 'month') {
    return `${y}-${m}`;
  }
  if (granularity === 'day') {
    return `${y}-${m}-${d}`;
  }
  const monday = new Date(
    date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS,
  );
  return `${monday.getUTCFullYear()}-${pad2(monday.getUTCMonth() + 1)}-${pad2(monday.getUTCDate())}`;
}

/**
 * Claves de todos los baldes del rango, con ceros garantizados.
 *
 * @throws {BadRequestException} Si el rango produce más de `REPORT_SERIES_MAX_BUCKETS`.
 */
export function seriesBucketKeys(
  from: Date,
  to: Date,
  granularity: ReportSeriesGranularity,
): string[] {
  const keys: string[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const key = seriesBucketKey(new Date(t), granularity);
    if (keys.at(-1) !== key) {
      keys.push(key);
    }
  }
  if (keys.length > REPORT_SERIES_MAX_BUCKETS) {
    throw new BadRequestException(
      `range too long for granularity ${granularity} (max ${REPORT_SERIES_MAX_BUCKETS} buckets)`,
    );
  }
  return keys;
}

/** Suma los movimientos en los baldes; ignora los que caen fuera del rango pedido. */
export function buildSeriesBuckets(
  keys: string[],
  granularity: ReportSeriesGranularity,
  rows: Array<{
    businessDate: Date;
    kind: CashMovementKind;
    amount: number;
  }>,
): ReportSeriesBucket[] {
  const byKey = new Map<string, ReportSeriesBucket>(
    keys.map((key) => [key, { bucket: key, income: 0, refunded: 0, net: 0 }]),
  );
  for (const row of rows) {
    const bucket = byKey.get(seriesBucketKey(row.businessDate, granularity));
    if (!bucket) {
      continue;
    }
    if (row.kind === CashMovementKind.OUTCOME) {
      bucket.refunded += row.amount;
    } else {
      bucket.income += row.amount;
    }
    bucket.net = bucket.income - bucket.refunded;
  }
  return [...byKey.values()];
}
