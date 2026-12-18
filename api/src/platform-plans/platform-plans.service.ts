import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContractStatus, ContractType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_AI_QUOTA_TOKEN_LIMIT,
  PLATFORM_ACCESS_GRACE_DAYS,
  PLATFORM_UNLIMITED_TENANT_IDS,
  addCalendarDays,
} from '../tenants/platform-trial';

const MODULE_KEY = /^[a-z][a-z0-9-]{0,39}$/;

@Injectable()
export class PlatformPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string) {
    const admin = await this.requireAdminTenant(tenantId);
    const packs = await this.prisma.pack.findMany({
      where: { tenantId: admin.id, originServiceId: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        price: true,
        billingPeriod: true,
        active: true,
      },
    });
    const modules = await this.prisma.platformPlanModule.findMany({
      where: { packId: { in: packs.map(({ id }) => id) } },
    });
    const byPackId = new Map(modules.map((entry) => [entry.packId, entry]));
    return packs.map((pack) => ({
      ...pack,
      modules: byPackId.get(pack.id)?.modules ?? [],
      aiQuotaTokenLimit: byPackId.get(pack.id)?.aiQuotaTokenLimit ?? null,
    }));
  }

  async updateModules(
    tenantId: string,
    packId: string,
    modules: string[],
    actor: { profileType: 'STAFF' | 'MEMBER' | 'IDENTITY'; userId: string },
    aiQuotaTokenLimit?: number | null,
  ) {
    const admin = await this.requireAdminTenant(tenantId);
    if (
      modules.length === 0 ||
      modules.some((module) => !MODULE_KEY.test(module)) ||
      new Set(modules).size !== modules.length
    ) {
      throw new BadRequestException('modules must be unique module keys');
    }
    const pack = await this.prisma.pack.findFirst({
      where: { id: packId, tenantId: admin.id, originServiceId: null },
      select: { id: true },
    });
    if (!pack) throw new NotFoundException('Platform plan not found');

    return this.prisma.$transaction(async (tx) => {
      const before = await tx.platformPlanModule.findUnique({
        where: { packId },
      });
      const updated = await tx.platformPlanModule.upsert({
        where: { packId },
        create: {
          packId,
          modules,
          aiQuotaTokenLimit: aiQuotaTokenLimit ?? null,
        },
        update: {
          modules,
          ...(aiQuotaTokenLimit !== undefined ? { aiQuotaTokenLimit } : {}),
        },
      });
      await this.audit.recordInTx(tx, {
        tenantId: admin.id,
        actor,
        action: 'platform_plan.modules.update',
        entityType: 'platform_plan',
        entityId: packId,
        before: before
          ? {
              modules: before.modules,
              aiQuotaTokenLimit: before.aiQuotaTokenLimit,
            }
          : null,
        after: {
          modules: updated.modules,
          aiQuotaTokenLimit: updated.aiQuotaTokenLimit,
        },
      });
      return {
        packId: updated.packId,
        modules: updated.modules,
        aiQuotaTokenLimit: updated.aiQuotaTokenLimit,
      };
    });
  }

  /**
   * Límite mensual de IA del tenant. `null` = sin límite (solo allowlist de
   * plataforma demo/admin y planes que lo dejan vacío a propósito).
   *
   * @remarks Sin plan vigente, fuera de la gracia o plan sin configurar cae
   * al default acotado; nunca queda ilimitado por ausencia de datos.
   */
  async getTenantAiQuotaTokenLimit(tenantId: string): Promise<number | null> {
    if (PLATFORM_UNLIMITED_TENANT_IDS.has(tenantId)) return null;

    const now = new Date();
    const live = await this.prisma.contract.findFirst({
      where: {
        tenantId,
        contractType: ContractType.TENANT,
        status: ContractStatus.ACTIVE,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      orderBy: { startsAt: 'desc' },
      select: { packId: true },
    });
    if (!live) {
      const last = await this.prisma.contract.findFirst({
        where: { tenantId, contractType: ContractType.TENANT },
        orderBy: { endsAt: 'desc' },
        select: { packId: true, endsAt: true, startsAt: true },
      });
      if (!last) return DEFAULT_AI_QUOTA_TOKEN_LIMIT;
      const anchor = last.endsAt ?? last.startsAt;
      const graceEnds = addCalendarDays(anchor, PLATFORM_ACCESS_GRACE_DAYS);
      if (now.getTime() > graceEnds.getTime()) {
        return DEFAULT_AI_QUOTA_TOKEN_LIMIT;
      }
      return this.planQuota(last.packId);
    }
    return this.planQuota(live.packId);
  }

  private async planQuota(packId: string): Promise<number | null> {
    const admin = await this.prisma.tenant.findUnique({
      where: { slug: 'admin' },
      select: { id: true },
    });
    if (!admin) return DEFAULT_AI_QUOTA_TOKEN_LIMIT;

    const pack = await this.prisma.pack.findFirst({
      where: { id: packId, tenantId: admin.id, originServiceId: null },
      select: { id: true },
    });
    if (!pack) return DEFAULT_AI_QUOTA_TOKEN_LIMIT;

    const plan = await this.prisma.platformPlanModule.findUnique({
      where: { packId },
      select: { aiQuotaTokenLimit: true },
    });
    return plan ? plan.aiQuotaTokenLimit : DEFAULT_AI_QUOTA_TOKEN_LIMIT;
  }

  async getTenantModules(tenantId: string): Promise<string[]> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true },
    });
    if (!tenant) return [];
    if (tenant.slug === 'admin') return ['club', 'ecommerce'];

    const admin = await this.prisma.tenant.findUnique({
      where: { slug: 'admin' },
      select: { id: true },
    });
    if (!admin) return ['club'];

    const now = new Date();
    const live = await this.prisma.contract.findFirst({
      where: {
        tenantId,
        contractType: ContractType.TENANT,
        status: ContractStatus.ACTIVE,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      orderBy: { startsAt: 'desc' },
      select: { packId: true },
    });
    const last =
      live ??
      (await this.prisma.contract.findFirst({
        where: { tenantId, contractType: ContractType.TENANT },
        orderBy: { endsAt: 'desc' },
        select: { packId: true },
      }));
    if (!last) return ['club'];

    const pack = await this.prisma.pack.findUnique({
      where: { id: last.packId },
      select: { tenantId: true },
    });
    if (pack?.tenantId !== admin.id) return ['club'];

    const plan = await this.prisma.platformPlanModule.findUnique({
      where: { packId: last.packId },
      select: { modules: true },
    });
    return plan?.modules ?? [];
  }

  private async requireAdminTenant(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true },
    });
    if (tenant?.slug !== 'admin') {
      throw new ForbiddenException(
        'Platform plans can only be managed by admin',
      );
    }
    return tenant;
  }
}
