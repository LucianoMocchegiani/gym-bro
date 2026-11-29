import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../roles/decorators/require-permission.decorator';
import { REQUIRED_PLATFORM_MODULE } from '../tenant/decorators/require-platform-module.decorator';
import { MembersController } from './members.controller';
import { CreateMemberDto } from './dto/member.dto';

describe('MembersController shared people routes', () => {
  const reflector = new Reflector();
  const sharedRoutes = [
    ['list', 'members.read'],
    ['findOne', 'members.read'],
    ['create', 'members.write'],
    ['update', 'members.write'],
    ['updateStatus', 'members.deactivate'],
    ['remove', 'members.deactivate'],
  ] as const;

  it.each(sharedRoutes)(
    '%s is available to Club or E-commerce with its permission',
    (handler, permission) => {
      const candidate: unknown = Object.getOwnPropertyDescriptor(
        MembersController.prototype,
        handler,
      )?.value;
      if (typeof candidate !== 'function') throw new Error('Handler not found');
      expect(reflector.get(REQUIRED_PLATFORM_MODULE, candidate)).toEqual([
        'club',
        'ecommerce',
      ]);
      expect(reflector.get(PERMISSIONS_KEY, candidate)).toEqual([permission]);
    },
  );

  it('keeps purchases E-commerce-only', () => {
    const candidate: unknown = Object.getOwnPropertyDescriptor(
      MembersController.prototype,
      'listCustomerPurchases',
    )?.value;
    if (typeof candidate !== 'function') throw new Error('Handler not found');
    expect(reflector.get(REQUIRED_PLATFORM_MODULE, candidate)).toBe(
      'ecommerce',
    );
    expect(reflector.get(PERMISSIONS_KEY, candidate)).toEqual(['members.read']);
  });

  it('rejects Club-only fields on E-commerce creation', async () => {
    const service = { create: jest.fn() };
    const plans = {
      getTenantModules: jest.fn().mockResolvedValue(['ecommerce']),
    };
    const controller = new MembersController(service as never, plans as never);
    const dto = Object.assign(new CreateMemberDto(), {
      email: 'buyer@example.test',
      name: 'Buyer',
      document: 'private-document',
    });

    await expect(
      controller.create(
        'tenant-1',
        { profileType: 'STAFF', userId: 'staff-1' } as never,
        dto,
      ),
    ).rejects.toThrow('requieren el módulo Club');
    expect(service.create).not.toHaveBeenCalled();
  });

  it('rejects Club-only fields on E-commerce updates', async () => {
    const service = { update: jest.fn() };
    const plans = {
      getTenantModules: jest.fn().mockResolvedValue(['ecommerce']),
    };
    const controller = new MembersController(service as never, plans as never);

    await expect(
      controller.update(
        'tenant-1',
        { profileType: 'STAFF', userId: 'staff-1' } as never,
        'member-1',
        { branchId: 'club-branch' },
      ),
    ).rejects.toThrow('requieren el módulo Club');
    expect(service.update).not.toHaveBeenCalled();
  });

  it('does not expose Club-only fields to E-commerce tenants', async () => {
    const service = {
      findOne: jest.fn().mockResolvedValue({
        id: 'member-1',
        tenantId: 'tenant-1',
        email: 'buyer@example.test',
        name: 'Buyer',
        phone: null,
        document: 'private-document',
        imageUrl: '/private-image',
        branchId: 'club-branch',
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    };
    const plans = {
      getTenantModules: jest.fn().mockResolvedValue(['ecommerce']),
    };
    const controller = new MembersController(service as never, plans as never);

    const result = await controller.findOne('tenant-1', 'member-1');

    expect(result).toMatchObject({
      document: null,
      imageUrl: null,
      branchId: null,
    });
    expect(JSON.stringify(result)).not.toContain('private-document');
    expect(JSON.stringify(result)).not.toContain('club-branch');
    expect(result).toMatchObject({
      email: 'buyer@example.test',
      status: 'ACTIVE',
    });
  });
});
