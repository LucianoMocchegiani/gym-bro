import { BadRequestException } from '@nestjs/common';
import { CashMovementKind } from '@prisma/client';
import {
  buildSeriesBuckets,
  seriesBucketKey,
  seriesBucketKeys,
} from './reports-series';

/** Date `@db.Date` (medianoche UTC), como lo devuelve Prisma. */
const d = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);

describe('reports series', () => {
  it('fills every bucket of the range, including empty ones', () => {
    expect(seriesBucketKeys(d('2026-11-01'), d('2026-12-15'), 'month')).toEqual(
      ['2026-11', '2026-12'],
    );
  });

  it('starts weeks on Monday', () => {
    // 2026-12-18 es viernes → balde = semana del lunes 14.
    expect(seriesBucketKey(d('2026-12-18'), 'week')).toBe('2026-12-14');
    expect(seriesBucketKey(d('2026-12-14'), 'week')).toBe('2026-12-14');
    expect(seriesBucketKey(d('2026-12-20'), 'week')).toBe('2026-12-14');
    expect(seriesBucketKey(d('2026-12-21'), 'week')).toBe('2026-12-21');
  });

  it('sums income and refunds per bucket and ignores days outside the range', () => {
    const keys = seriesBucketKeys(d('2026-11-01'), d('2026-12-31'), 'month');
    const buckets = buildSeriesBuckets(keys, 'month', [
      {
        businessDate: d('2026-11-03'),
        kind: CashMovementKind.INCOME,
        amount: 1000,
      },
      {
        businessDate: d('2026-11-20'),
        kind: CashMovementKind.OUTCOME,
        amount: 200,
      },
      {
        businessDate: d('2026-12-01'),
        kind: CashMovementKind.INCOME,
        amount: 500,
      },
      {
        businessDate: d('2026-10-31'),
        kind: CashMovementKind.INCOME,
        amount: 9999,
      },
    ]);
    expect(buckets).toEqual([
      { bucket: '2026-11', income: 1000, refunded: 200, net: 800 },
      { bucket: '2026-12', income: 500, refunded: 0, net: 500 },
    ]);
  });

  it('rejects ranges with too many buckets', () => {
    expect(() =>
      seriesBucketKeys(d('2024-01-01'), d('2026-12-31'), 'day'),
    ).toThrow(BadRequestException);
  });
});
