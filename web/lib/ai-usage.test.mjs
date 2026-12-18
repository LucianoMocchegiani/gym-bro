import assert from 'node:assert/strict';
import test from 'node:test';
import { currentBusinessMonthRange, summarizeAiUsage } from './ai-usage.mjs';

test('uses Buenos Aires month boundaries, including year rollover', () => {
  assert.deepEqual(currentBusinessMonthRange('2026-12-15'), {
    from: '2026-12-01T00:00:00-03:00',
    to: '2027-01-01T00:00:00-03:00',
  });
});

test('sums measured usage and marks missing token counts as partial', () => {
  assert.deepEqual(
    summarizeAiUsage([
      {
        model: 'm1', outcome: 'ok', turns: 2, turnsWithInputTokens: 2,
        turnsWithOutputTokens: 2, inputTokens: 30, outputTokens: 10, durationMs: 500,
      },
      {
        model: 'm2', outcome: 'error', turns: 1, turnsWithInputTokens: 0,
        turnsWithOutputTokens: 1, inputTokens: null, outputTokens: 4, durationMs: 100,
      },
    ]),
    {
      turns: 3,
      inputTokens: 30,
      outputTokens: 14,
      durationMs: 600,
      incomplete: true,
    },
  );
});
