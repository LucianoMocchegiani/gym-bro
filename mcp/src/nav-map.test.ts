import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { suggestNavLinks } from './nav-map.js';

describe('suggestNavLinks', () => {
  it('filters module-specific routes even when permission codes include them', () => {
    const links = suggestNavLinks(
      '',
      [
        'access.verify',
        'members.read',
        'catalog.write',
        'products.read',
        'transaction_items.refund',
        'tenant.settings.read',
      ],
      ['ecommerce'],
    );
    const hrefs = links.map(({ href }) => href);
    assert.ok(hrefs.includes('/dashboard/productos'));
    assert.ok(hrefs.includes('/dashboard/config'));
    assert.ok(hrefs.includes('/dashboard/devoluciones'));
    assert.ok(!hrefs.includes('/dashboard/puerta'));
    assert.ok(!hrefs.includes('/dashboard/afiliados'));
    assert.ok(!hrefs.includes('/dashboard/packs'));
  });
});
