/**
 * Clave del balde que contiene `ymd` (semana empieza lunes), igual que la API
 * (`api/src/reports/reports-series.ts`).
 */
export function reportBucketKey(
  ymd: string,
  granularity: 'day' | 'week' | 'month' | 'year',
): string {
  if (granularity === 'year') {
    return ymd.slice(0, 4);
  }
  if (granularity === 'month') {
    return ymd.slice(0, 7);
  }
  if (granularity === 'day') {
    return ymd;
  }
  const date = new Date(`${ymd}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
