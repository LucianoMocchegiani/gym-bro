import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatAccessChannel } from './access-labels.ts';

test('marks seeded access events as demo without changing real channels', () => {
  assert.equal(formatAccessChannel('zkteco', 'DEMO: sample'), 'ZKTeco · DEMO');
  assert.equal(formatAccessChannel('zkteco', null), 'ZKTeco');
});
