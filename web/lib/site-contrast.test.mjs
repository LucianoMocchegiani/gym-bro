import assert from 'node:assert/strict';
import { test } from 'node:test';
import { siteButtonInkIssue } from './site-contrast.ts';

test('rejects button text that does not read on the brand color', () => {
  assert.equal(siteButtonInkIssue('#a3e635', '#0a0a0a'), null);
  assert.ok(siteButtonInkIssue('#a3e635', '#ffffff'));
  assert.ok(siteButtonInkIssue('#a3e635', '#eeeeee'));
  assert.ok(siteButtonInkIssue('#a3e635', 'red'));
  assert.ok(siteButtonInkIssue('#0b5394', '#0a0a0a'));
  assert.equal(siteButtonInkIssue('#0b5394', '#ffffff'), null);
});
