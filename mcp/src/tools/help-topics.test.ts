import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { helpTopicsForModules } from './help-topics.js';

describe('helpTopicsForModules', () => {
  it('keeps Club and E-commerce topics out of an E-commerce-only tenant', () => {
    const topics = helpTopicsForModules(['ecommerce']);
    assert.ok(topics.includes('ecommerce'));
    assert.ok(topics.includes('gastos'));
    assert.ok(!topics.includes('afiliados'));
    assert.ok(!topics.includes('puerta'));
  });

  it('combines module topics and preserves the public general help list', () => {
    const combined = helpTopicsForModules(['club', 'ecommerce']);
    assert.ok(combined.includes('afiliados'));
    assert.ok(combined.includes('ecommerce'));
    assert.equal(new Set(combined).size, combined.length);
    assert.ok(helpTopicsForModules().includes('producto'));
  });
});
