import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseTenantModules } from './tenant-modules.js';

describe('parseTenantModules', () => {
  it('returns the module list from the tenant API', () => {
    assert.deepEqual(parseTenantModules({ modules: ['ecommerce', 'club'] }), [
      'ecommerce',
      'club',
    ]);
  });

  it('rejects missing or malformed module lists', () => {
    for (const value of [null, {}, { modules: 'club' }, { modules: ['club', 1] }]) {
      assert.throws(() => parseTenantModules(value), /Invalid tenant modules response/);
    }
  });
});
