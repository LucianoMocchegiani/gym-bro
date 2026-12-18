import { reportBucketKey } from './report-buckets.ts';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('reportBucketKey', () => {
  it('matches the API bucket keys', () => {
    assert.equal(reportBucketKey('2026-12-18', 'year'), '2026');
    assert.equal(reportBucketKey('2026-12-18', 'month'), '2026-12');
    assert.equal(reportBucketKey('2026-12-18', 'day'), '2026-12-18');
  });

  it('starts weeks on Monday', () => {
    // 2026-12-18 es viernes → balde = semana del lunes 14.
    assert.equal(reportBucketKey('2026-12-18', 'week'), '2026-12-14');
    assert.equal(reportBucketKey('2026-12-14', 'week'), '2026-12-14');
    assert.equal(reportBucketKey('2026-12-20', 'week'), '2026-12-14');
    assert.equal(reportBucketKey('2026-12-21', 'week'), '2026-12-21');
  });
});
