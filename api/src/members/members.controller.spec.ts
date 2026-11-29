import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../roles/decorators/require-permission.decorator';
import { REQUIRED_PLATFORM_MODULE } from '../tenant/decorators/require-platform-module.decorator';
import { MembersController } from './members.controller';

describe('MembersController customer endpoints', () => {
  const reflector = new Reflector();

  for (const handler of [
    'listCustomers',
    'createCustomer',
    'listCustomerPurchases',
  ] as const) {
    it(`${handler} is scoped to Ecommerce and its member permission`, () => {
      const method = MembersController.prototype[handler];
      expect(reflector.get(REQUIRED_PLATFORM_MODULE, method)).toBe('ecommerce');
      expect(reflector.get(PERMISSIONS_KEY, method)).toEqual([
        handler === 'createCustomer' ? 'members.write' : 'members.read',
      ]);
    });
  }
});
