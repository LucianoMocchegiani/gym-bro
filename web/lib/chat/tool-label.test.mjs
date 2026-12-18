import assert from 'node:assert/strict';
import test from 'node:test';
import { toolLineLabel } from './tool-label.ts';

test('report tools have distinct user-facing labels', () => {
  assert.equal(toolLineLabel('get_reports_summary', false), 'Consultó reportes generales');
  assert.equal(
    toolLineLabel('get_member_reports_summary', false),
    'Consultó reportes de un afiliado',
  );
  assert.equal(
    toolLineLabel('faciliter_mcp__get_reports_summary', true),
    'Consultando reportes generales…',
  );
  assert.equal(
    toolLineLabel('get_reports_series', false),
    'Consultó la comparativa de reportes',
  );
  assert.equal(
    toolLineLabel('faciliter_mcp__get_reports_series', true),
    'Consultando la comparativa de reportes…',
  );
});
