import { ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformPlansService } from './platform-plans.service';

describe('PlatformPlansService', () => {
  const prisma = {
    tenant: { findUnique: jest.fn() },
    contract: { findFirst: jest.fn() },
    pack: { findUnique: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
    platformPlanModule: { findUnique: jest.fn(), findMany: jest.fn() },
  };
  const service = new PlatformPlansService(
    prisma as unknown as PrismaService,
    {} as AuditService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('keeps legacy tenants on Club when they have no platform contract', async () => {
    prisma.tenant.findUnique
      .mockResolvedValueOnce({ id: 'gym-1', slug: 'gym' })
      .mockResolvedValueOnce({ id: 'admin' });
    prisma.contract.findFirst.mockResolvedValue(null);

    await expect(service.getTenantModules('gym-1')).resolves.toEqual(['club']);
  });

  it('returns modules only from a platform plan belonging to admin', async () => {
    prisma.tenant.findUnique
      .mockResolvedValueOnce({ id: 'gym-1', slug: 'gym' })
      .mockResolvedValueOnce({ id: 'admin' });
    prisma.contract.findFirst.mockResolvedValueOnce({ packId: 'pack-1' });
    prisma.pack.findUnique.mockResolvedValue({ tenantId: 'admin' });
    prisma.platformPlanModule.findUnique.mockResolvedValue({
      modules: ['ecommerce'],
    });

    await expect(service.getTenantModules('gym-1')).resolves.toEqual([
      'ecommerce',
    ]);
  });

  it('fails closed when an admin plan has no module configuration', async () => {
    prisma.tenant.findUnique
      .mockResolvedValueOnce({ id: 'gym-1', slug: 'gym' })
      .mockResolvedValueOnce({ id: 'admin' });
    prisma.contract.findFirst.mockResolvedValueOnce({ packId: 'pack-1' });
    prisma.pack.findUnique.mockResolvedValue({ tenantId: 'admin' });
    prisma.platformPlanModule.findUnique.mockResolvedValue(null);

    await expect(service.getTenantModules('gym-1')).resolves.toEqual([]);
  });

  it('returns the monthly AI quota from the tenant current platform plan', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ id: 'admin' });
    prisma.contract.findFirst.mockResolvedValue({ packId: 'pack-1' });
    prisma.pack.findFirst.mockResolvedValue({ id: 'pack-1' });
    prisma.platformPlanModule.findUnique.mockResolvedValue({
      aiQuotaTokenLimit: 100_000_000,
    });

    await expect(service.getTenantAiQuotaTokenLimit('gym-1')).resolves.toBe(
      100_000_000,
    );
  });

  it('does not apply a quota from a non-platform pack', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ id: 'admin' });
    prisma.contract.findFirst.mockResolvedValue({ packId: 'pack-1' });
    prisma.pack.findFirst.mockResolvedValue(null);

    await expect(
      service.getTenantAiQuotaTokenLimit('gym-1'),
    ).resolves.toBeNull();
    expect(prisma.platformPlanModule.findUnique).not.toHaveBeenCalled();
  });

  it('only permits the admin tenant to modify platform plan modules', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ id: 'gym-1', slug: 'gym' });

    await expect(
      service.updateModules('gym-1', 'pack-1', ['ecommerce'], {
        profileType: 'STAFF',
        userId: 'staff-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
