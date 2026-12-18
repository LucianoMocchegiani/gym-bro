import { ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformPlansService } from './platform-plans.service';
import { DEFAULT_AI_QUOTA_TOKEN_LIMIT } from '../tenants/platform-trial';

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

  it('falls back to the default quota when the pack is not a platform plan', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ id: 'admin' });
    prisma.contract.findFirst.mockResolvedValue({ packId: 'pack-1' });
    prisma.pack.findFirst.mockResolvedValue(null);

    await expect(service.getTenantAiQuotaTokenLimit('gym-1')).resolves.toBe(
      DEFAULT_AI_QUOTA_TOKEN_LIMIT,
    );
    expect(prisma.platformPlanModule.findUnique).not.toHaveBeenCalled();
  });

  it('falls back to the default quota when the tenant never had a plan', async () => {
    prisma.contract.findFirst.mockResolvedValue(null);

    await expect(service.getTenantAiQuotaTokenLimit('gym-1')).resolves.toBe(
      DEFAULT_AI_QUOTA_TOKEN_LIMIT,
    );
  });

  it('falls back to the default quota once the platform grace has passed', async () => {
    const longAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    prisma.contract.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        packId: 'pack-1',
        endsAt: longAgo,
        startsAt: longAgo,
      });

    await expect(service.getTenantAiQuotaTokenLimit('gym-1')).resolves.toBe(
      DEFAULT_AI_QUOTA_TOKEN_LIMIT,
    );
    expect(prisma.platformPlanModule.findUnique).not.toHaveBeenCalled();
  });

  it('keeps the plan quota during the platform grace window', async () => {
    const yesteday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    prisma.contract.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        packId: 'pack-1',
        endsAt: yesteday,
        startsAt: yesteday,
      });
    prisma.tenant.findUnique.mockResolvedValue({ id: 'admin' });
    prisma.pack.findFirst.mockResolvedValue({ id: 'pack-1' });
    prisma.platformPlanModule.findUnique.mockResolvedValue({
      aiQuotaTokenLimit: 50_000,
    });

    await expect(service.getTenantAiQuotaTokenLimit('gym-1')).resolves.toBe(
      50_000,
    );
  });

  it('leaves unlimited platform tenants without a quota', async () => {
    await expect(
      service.getTenantAiQuotaTokenLimit(
        '00000000-0000-4000-8000-000000000001',
      ),
    ).resolves.toBeNull();
    expect(prisma.contract.findFirst).not.toHaveBeenCalled();
  });

  it('honours a plan that explicitly sets no quota', async () => {
    prisma.contract.findFirst.mockResolvedValue({ packId: 'pack-1' });
    prisma.tenant.findUnique.mockResolvedValue({ id: 'admin' });
    prisma.pack.findFirst.mockResolvedValue({ id: 'pack-1' });
    prisma.platformPlanModule.findUnique.mockResolvedValue({
      aiQuotaTokenLimit: null,
    });

    await expect(
      service.getTenantAiQuotaTokenLimit('gym-1'),
    ).resolves.toBeNull();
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
