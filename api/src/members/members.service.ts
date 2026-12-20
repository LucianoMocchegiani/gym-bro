import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessAttemptResult,
  ContractStatus,
  Member,
  MemberStatus,
  Prisma,
  ReservationStatus,
  TenantStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AUDIT_ACTIONS, AuditActor } from '../audit/audit.types';
import { AuditService } from '../audit/audit.service';
import {
  ListResult,
  normalizeListQuery,
  resolveOrderField,
  toListResult,
} from '../common/list';
import { TEMPORARY_PASSWORD } from '../common/temporary-password';
import { businessDayStartUtc } from '../common/business-date';
import { currentContractWhere } from '../common/current-contract';
import { ContractsService } from '../contracts/contracts.service';
import { ContractDetail } from '../contracts/contracts.types';
import { IdentityService } from '../auth/identity.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertValidTenantSlug,
  normalizeTenantSlug,
} from '../tenants/tenant-slug';
import { UploadService } from '../upload/upload.service';
import {
  CreateMemberDto,
  ListMembersQueryDto,
  UpdateMemberDto,
  UpdateMemberStatusDto,
} from './dto/member.dto';
import {
  CustomerProductPurchase,
  MemberAccountDetail,
  MemberDetail,
} from './members.types';

/** Cantidad de pagos recientes en estado de cuenta. */
const RECENT_PAYMENTS_LIMIT = 20;

/** Whitelist de orden para {@link MembersService.list}. */
const MEMBER_ORDER_FIELDS = ['createdAt', 'name', 'email', 'status'] as const;

/**
 * CRUD de afiliados y estado de cuenta (CU-AFI-001..005).
 *
 * @remarks Credencial SSI diferida (E6). Login solo si status ACTIVE.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly contractsService: ContractsService,
    private readonly identities: IdentityService,
    private readonly upload: UploadService,
  ) {}

  /**
   * Lista afiliados del tenant (paginado; más recientes primero por defecto).
   *
   * @remarks `q` busca en email, name y document (contains, case-insensitive).
   */
  async list(
    tenantId: string,
    query: ListMembersQueryDto = {},
    includeClubFields = true,
  ): Promise<ListResult<MemberDetail>> {
    await this.assertTenantExists(tenantId);
    const n = normalizeListQuery(query);
    const orderField = resolveOrderField(
      n.orderBy,
      MEMBER_ORDER_FIELDS,
      'createdAt',
    );
    const now = new Date();
    const currentContract = currentContractWhere(now);
    const where: Prisma.MemberWhereInput = {
      tenantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.contract === 'CURRENT'
        ? { contracts: { some: currentContract } }
        : query.contract === 'NONE'
          ? { contracts: { none: currentContract } }
          : {}),
      ...(query.lastAccessBefore
        ? {
            accessAttempts: {
              none: {
                result: AccessAttemptResult.ALLOWED,
                createdAt: { gte: businessDayStartUtc(query.lastAccessBefore) },
              },
            },
          }
        : {}),
      ...(n.q
        ? {
            OR: [
              { email: { contains: n.q, mode: 'insensitive' } },
              { name: { contains: n.q, mode: 'insensitive' } },
              { phone: { contains: n.q, mode: 'insensitive' } },
              ...(includeClubFields
                ? [
                    {
                      document: { contains: n.q, mode: 'insensitive' as const },
                    },
                  ]
                : []),
            ],
          }
        : {}),
    };
    const [members, total] = await this.prisma.$transaction([
      this.prisma.member.findMany({
        where,
        orderBy: { [orderField]: n.order },
        skip: n.skip,
        take: n.take,
      }),
      this.prisma.member.count({ where }),
    ]);
    const lastAccess = await this.lastAccessByMember(
      tenantId,
      members.map((m) => m.id),
    );
    return toListResult(
      members.map((m) => this.toDetail(m, lastAccess.get(m.id) ?? null)),
      total,
      n.page,
      n.pageSize,
    );
  }

  async listCustomerPurchases(
    tenantId: string,
    customerId: string,
  ): Promise<CustomerProductPurchase[]> {
    await this.findInTenant(tenantId, customerId);
    return this.prisma.$queryRaw<CustomerProductPurchase[]>`
      SELECT ti.id, p.name AS "productName", s.quantity, ti.amount,
             ti.status, ti.method, ti.created_at AS "createdAt"
      FROM product_sale_items s
      JOIN transaction_items ti ON ti.id = s.transaction_item_id
      JOIN products p ON p.id = s.product_id AND p.tenant_id = s.tenant_id
      WHERE s.tenant_id = ${tenantId}::uuid
        AND ti.member_id = ${customerId}::uuid
        AND s.status = 'SOLD'::product_sale_status
      ORDER BY ti.created_at DESC
      LIMIT 100`;
  }

  /**
   * Detalle de un afiliado del tenant.
   */
  async findOne(tenantId: string, memberId: string): Promise<MemberDetail> {
    const member = await this.findInTenant(tenantId, memberId);
    const lastAccess = await this.lastAccessByMember(tenantId, [memberId]);
    return this.toDetail(member, lastAccess.get(memberId) ?? null);
  }

  /**
   * Estado de cuenta: ficha + contratos + pagos + placeholders deuda/reservas.
   *
   * @remarks CU-AFI-004 / CU-AFI-005. `debt` siempre AL_DIA hasta E5.
   * `coverage: 'current'` → solo contratos ACTIVE cuya vigencia incluye ahora
   * (filtro en DB). `coverage: 'all'` (default staff) → listado completo.
   */
  async getAccount(
    tenantId: string,
    memberId: string,
    options: {
      contractStatus?: ContractStatus;
      coverage?: 'current' | 'all';
    } = {},
  ): Promise<MemberAccountDetail> {
    const member = await this.findInTenant(tenantId, memberId);
    const coverage = options.coverage ?? 'all';
    const now = new Date();

    let contracts: ContractDetail[];
    if (coverage === 'current') {
      contracts = await this.contractsService.listAllByMember(
        tenantId,
        memberId,
        {
          coversAt: now,
          status: options.contractStatus ?? ContractStatus.ACTIVE,
        },
      );
    } else {
      const allContracts = await this.contractsService.listAllByMember(
        tenantId,
        memberId,
      );
      if (options.contractStatus) {
        contracts = allContracts.filter(
          (c) => c.status === options.contractStatus,
        );
      } else {
        contracts = [...allContracts].sort((a, b) => {
          const rank = (s: string) => (s === 'ACTIVE' ? 0 : 1);
          const byStatus = rank(a.status) - rank(b.status);
          if (byStatus !== 0) {
            return byStatus;
          }
          return b.createdAt.getTime() - a.createdAt.getTime();
        });
      }
    }

    const forSummary =
      coverage === 'current'
        ? contracts
        : contracts.filter((c) => c.status === 'ACTIVE');
    const totalCreditsRemaining = forSummary.reduce(
      (sum, c) => sum + c.creditBalances.reduce((s, b) => s + b.remaining, 0),
      0,
    );

    const transactionItems = await this.prisma.transactionItem.findMany({
      where: { tenantId, memberId },
      orderBy: { createdAt: 'desc' },
      take: RECENT_PAYMENTS_LIMIT,
      select: {
        id: true,
        amount: true,
        status: true,
        method: true,
        packId: true,
        createdAt: true,
      },
    });

    // Incluye clases en curso (útil en puerta); no solo startsAt futuro.
    const upcomingReservations = await this.prisma.reservation.findMany({
      where: {
        tenantId,
        memberId,
        status: ReservationStatus.CONFIRMED,
        session: { endsAt: { gte: new Date() } },
      },
      include: {
        session: {
          select: {
            id: true,
            startsAt: true,
            endsAt: true,
            service: { select: { name: true } },
          },
        },
      },
      orderBy: { session: { startsAt: 'asc' } },
      take: 20,
    });

    const lastAccess = await this.lastAccessByMember(tenantId, [memberId]);
    return {
      member: this.toDetail(member, lastAccess.get(memberId) ?? null),
      summary: {
        activeContracts: forSummary.length,
        hasAccessLibre: forSummary.some((c) => c.hasAccessLibre),
        totalCreditsRemaining,
      },
      debt: { amount: 0, status: 'AL_DIA' },
      contracts,
      recentTransactionItems: transactionItems.map((p) => ({
        id: p.id,
        amount: p.amount,
        status: p.status,
        method: p.method,
        packId: p.packId,
        createdAt: p.createdAt,
      })),
      reservations: upcomingReservations.map((r) => ({
        id: r.id,
        sessionId: r.sessionId,
        serviceName: r.session.service.name,
        startsAt: r.session.startsAt,
        endsAt: r.session.endsAt,
        status: r.status,
        coverage: r.coverage,
      })),
    };
  }

  /**
   * Alta de afiliado activo con password inicial (o `ChangeMe123!` temporal si no viene).
   */
  async create(
    tenantId: string,
    dto: CreateMemberDto,
    actor: AuditActor,
  ): Promise<MemberDetail> {
    await this.assertTenantExists(tenantId);
    const email = dto.email.trim().toLowerCase();
    const document = this.normalizeOptional(dto.document);
    const phone = this.normalizeOptional(dto.phone);
    const branchId = dto.branchId ?? null;

    if (branchId) {
      await this.assertBranchInTenant(tenantId, branchId);
    }

    const passwordHash = await bcrypt.hash(
      dto.password ?? TEMPORARY_PASSWORD,
      12,
    );

    try {
      const member = await this.prisma.$transaction(async (tx) => {
        const identity = await this.identities.ensure(tx, {
          email,
          passwordHash,
          name: dto.name.trim(),
          passwordTemporary: dto.password === undefined,
        });
        return tx.member.create({
          data: {
            tenantId,
            identityId: identity.id,
            email,
            name: dto.name.trim(),
            phone,
            document,
            imageUrl: dto.imageUrl ?? null,
            branchId,
            status: MemberStatus.ACTIVE,
          },
        });
      });
      const detail = this.toDetail(member);
      await this.audit.record({
        tenantId,
        actor,
        action: AUDIT_ACTIONS.memberCreate,
        entityType: 'member',
        entityId: member.id,
        before: null,
        after: this.auditSnapshot(detail),
      });
      return detail;
    } catch (error: unknown) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  /**
   * Antes de cobrar el alta web (CU-AFI-007): gym activo, la persona todavía
   * no es socia y su DNI/email están libres en el gym (RN-CTA-007).
   *
   * @throws {NotFoundException} Gym inexistente.
   * @throws {ForbiddenException} Gym suspendido o socio dado de baja/suspendido.
   * @throws {ConflictException} Ya es socio, o DNI/email de otro socio del gym.
   */
  async assertCanSelfJoin(
    identityId: string,
    tenantSlug: string,
    document: string,
  ): Promise<{ tenantId: string; email: string }> {
    const slug = normalizeTenantSlug(tenantSlug);
    assertValidTenantSlug(slug);
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
      select: { id: true, status: true },
    });
    if (!tenant) {
      throw new NotFoundException(`Tenant slug "${slug}" not found`);
    }
    if (tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Tenant is suspended');
    }

    const existing = await this.prisma.member.findUnique({
      where: { tenantId_identityId: { tenantId: tenant.id, identityId } },
      select: { status: true },
    });
    if (existing) {
      if (existing.status !== MemberStatus.ACTIVE) {
        throw new ForbiddenException('Membership is not active');
      }
      throw new ConflictException('Already a member of this gym');
    }

    const email = await this.requireIdentityEmail(identityId);
    const taken = await this.prisma.member.findFirst({
      where: {
        tenantId: tenant.id,
        OR: [{ document: document.trim() }, { email }],
      },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(
        'Member email or document already exists in tenant',
      );
    }
    return { tenantId: tenant.id, email };
  }

  /**
   * Crea el socio de un alta web ya pagada (CU-AFI-007, RN-CTA-007). Queda
   * ACTIVE sin pasar por staff.
   *
   * @remarks Idempotente: si la persona ya es socia activa devuelve esa fila.
   * @throws {ForbiddenException} Socio dado de baja/suspendido.
   * @throws {ConflictException} DNI/email tomados por otro socio en el medio.
   */
  async createFromPaidSignup(input: {
    tenantId: string;
    identityId: string;
    name: string;
    document: string;
    phone: string | null;
  }): Promise<string> {
    const { tenantId, identityId } = input;
    const existing = await this.prisma.member.findUnique({
      where: { tenantId_identityId: { tenantId, identityId } },
      select: { id: true, status: true },
    });
    if (existing) {
      if (existing.status !== MemberStatus.ACTIVE) {
        throw new ForbiddenException('Membership is not active');
      }
      return existing.id;
    }

    const email = await this.requireIdentityEmail(identityId);
    let member: Member;
    try {
      member = await this.prisma.member.create({
        data: {
          tenantId,
          identityId,
          email,
          name: input.name.trim(),
          phone: this.normalizeOptional(input.phone),
          document: input.document.trim(),
          status: MemberStatus.ACTIVE,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const concurrent = await this.prisma.member.findUnique({
          where: { tenantId_identityId: { tenantId, identityId } },
          select: { id: true, status: true },
        });
        if (concurrent) {
          if (concurrent.status !== MemberStatus.ACTIVE) {
            throw new ForbiddenException('Membership is not active');
          }
          return concurrent.id;
        }
      }
      this.rethrowUniqueConflict(error);
      throw error;
    }
    await this.audit.record({
      tenantId,
      actor: { profileType: 'IDENTITY', userId: identityId },
      action: AUDIT_ACTIONS.memberSelfJoin,
      entityType: 'member',
      entityId: member.id,
      before: null,
      after: this.auditSnapshot(this.toDetail(member)),
    });
    return member.id;
  }

  private async requireIdentityEmail(identityId: string): Promise<string> {
    const identity = await this.prisma.identity.findUnique({
      where: { id: identityId },
      select: { email: true },
    });
    if (!identity) {
      throw new NotFoundException('Identity not found');
    }
    return identity.email;
  }

  /**
   * Edita ficha (sin status ni password).
   */
  async update(
    tenantId: string,
    memberId: string,
    dto: UpdateMemberDto,
    actor: AuditActor,
  ): Promise<MemberDetail> {
    if (
      dto.email === undefined &&
      dto.name === undefined &&
      dto.phone === undefined &&
      dto.document === undefined &&
      dto.imageUrl === undefined &&
      dto.branchId === undefined
    ) {
      throw new BadRequestException(
        'Provide email, name, phone, document, imageUrl and/or branchId',
      );
    }

    const before = await this.findInTenant(tenantId, memberId);
    const data: Prisma.MemberUpdateInput = {};

    if (dto.email !== undefined) {
      data.email = dto.email.trim().toLowerCase();
    }
    if (dto.name !== undefined) {
      data.name = dto.name.trim();
    }
    if (dto.phone !== undefined) {
      data.phone = this.normalizeOptional(dto.phone);
    }
    if (dto.document !== undefined) {
      data.document = this.normalizeOptional(dto.document);
    }
    if (dto.imageUrl !== undefined) {
      data.imageUrl = dto.imageUrl ?? null;
    }
    if (dto.branchId !== undefined) {
      if (dto.branchId === null) {
        data.branch = { disconnect: true };
      } else {
        await this.assertBranchInTenant(tenantId, dto.branchId);
        data.branch = { connect: { id: dto.branchId } };
      }
    }

    try {
      const member = await this.prisma.member.update({
        where: { id: memberId },
        data,
      });
      const detail = this.toDetail(member);
      await this.audit.record({
        tenantId,
        actor,
        action: AUDIT_ACTIONS.memberUpdate,
        entityType: 'member',
        entityId: memberId,
        before: this.auditSnapshot(this.toDetail(before)),
        after: this.auditSnapshot(detail),
      });
      if (dto.imageUrl !== undefined) {
        await this.upload.replaceOwnedPublicImage(
          tenantId,
          before.imageUrl,
          dto.imageUrl,
        );
      }
      return detail;
    } catch (error: unknown) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  /**
   * Cambia status (ACTIVE / SUSPENDED / INACTIVE). Requiere flag peligroso.
   */
  async updateStatus(
    tenantId: string,
    memberId: string,
    dto: UpdateMemberStatusDto,
    actor: AuditActor,
  ): Promise<MemberDetail> {
    const before = await this.findInTenant(tenantId, memberId);
    if (before.status === dto.status) {
      return this.toDetail(before);
    }

    const member = await this.prisma.member.update({
      where: { id: memberId },
      data: { status: dto.status },
    });
    const detail = this.toDetail(member);
    await this.audit.record({
      tenantId,
      actor,
      action: AUDIT_ACTIONS.memberStatus,
      entityType: 'member',
      entityId: memberId,
      before: { status: before.status },
      after: { status: detail.status },
    });
    return detail;
  }

  /**
   * Eliminación segura de un afiliado (flag peligroso).
   *
   * @remarks Si el afiliado tiene historial (pagos, contratos, reservas,
   * waitlist, devoluciones, comprobantes, credenciales, movimientos de caja o
   * intentos de acceso) → bloqueo con recomendación de dar de baja
   * (`status INACTIVE` vía `members.deactivate`). Sin historial → borrado físico.
   * @throws {ConflictException} `MEMBER_HAS_HISTORY` si tiene historial.
   */
  async remove(
    tenantId: string,
    memberId: string,
    actor: AuditActor,
  ): Promise<{ deleted: true }> {
    const member = await this.findInTenant(tenantId, memberId);

    const counts = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: {
        _count: {
          select: {
            transactionItems: true,
            contracts: true,
            reservations: true,
            waitlistEntries: true,
            refundRequests: true,
            receipts: true,
            accessCredentials: true,
            credentialOffers: true,
            cashMovements: true,
            accessAttempts: true,
          },
        },
      },
    });
    const c = counts?._count ?? {
      transactionItems: 0,
      contracts: 0,
      reservations: 0,
      waitlistEntries: 0,
      refundRequests: 0,
      receipts: 0,
      accessCredentials: 0,
      credentialOffers: 0,
      cashMovements: 0,
      accessAttempts: 0,
    };
    const hasHistory = Object.values(c).some((n) => n > 0);

    if (hasHistory) {
      const reasons: string[] = [];
      if (c.transactionItems > 0) reasons.push(`${c.transactionItems} pago(s)`);
      if (c.contracts > 0) reasons.push(`${c.contracts} contratación(es)`);
      if (c.reservations > 0) reasons.push(`${c.reservations} reserva(s)`);
      if (c.waitlistEntries > 0) reasons.push(`${c.waitlistEntries} waitlist`);
      if (c.refundRequests > 0)
        reasons.push(`${c.refundRequests} devolución(es)`);
      if (c.receipts > 0) reasons.push(`${c.receipts} comprobante(s)`);
      if (c.accessCredentials > 0)
        reasons.push(`${c.accessCredentials} credencial(es)`);
      if (c.credentialOffers > 0)
        reasons.push(`${c.credentialOffers} oferta(s)`);
      if (c.cashMovements > 0)
        reasons.push(`${c.cashMovements} movimiento(s) de caja`);
      if (c.accessAttempts > 0)
        reasons.push(`${c.accessAttempts} intento(s) de acceso`);
      throw new ConflictException({
        statusCode: 409,
        message: `No se puede eliminar: el afiliado tiene historial (${reasons.join(', ')}). Dalo de baja desde la ficha.`,
        code: 'MEMBER_HAS_HISTORY',
        counts: c,
      });
    }

    await this.prisma.member.delete({ where: { id: memberId } });
    await this.upload.replaceOwnedPublicImage(tenantId, member.imageUrl, null);
    await this.audit.record({
      tenantId,
      actor,
      action: AUDIT_ACTIONS.memberDelete,
      entityType: 'member',
      entityId: memberId,
      before: this.auditSnapshot(this.toDetail(member)),
      after: null,
    });
    return { deleted: true };
  }

  private async assertTenantExists(tenantId: string): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }
  }

  private async assertBranchInTenant(
    tenantId: string,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId },
      select: { id: true },
    });
    if (!branch) {
      throw new BadRequestException(
        `Branch ${branchId} does not belong to this tenant`,
      );
    }
  }

  private async findInTenant(
    tenantId: string,
    memberId: string,
  ): Promise<Member> {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, tenantId },
    });
    if (!member) {
      throw new NotFoundException(`Member ${memberId} not found in tenant`);
    }
    return member;
  }

  private normalizeOptional(value: string | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }

  /** Último ingreso permitido (`ALLOWED`) por afiliado, en una query para toda la página. */
  private async lastAccessByMember(
    tenantId: string,
    memberIds: string[],
  ): Promise<Map<string, Date>> {
    if (memberIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.accessAttempt.groupBy({
      by: ['memberId'],
      where: {
        tenantId,
        memberId: { in: memberIds },
        result: AccessAttemptResult.ALLOWED,
      },
      _max: { createdAt: true },
    });
    const out = new Map<string, Date>();
    for (const row of rows) {
      if (row.memberId && row._max.createdAt) {
        out.set(row.memberId, row._max.createdAt);
      }
    }
    return out;
  }

  private toDetail(
    member: Member,
    lastAccessAt: Date | null = null,
  ): MemberDetail {
    return {
      id: member.id,
      tenantId: member.tenantId,
      email: member.email,
      name: member.name,
      phone: member.phone,
      document: member.document,
      imageUrl: member.imageUrl ?? null,
      branchId: member.branchId,
      status: member.status,
      lastAccessAt,
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
    };
  }

  private auditSnapshot(detail: MemberDetail): Prisma.InputJsonValue {
    return {
      email: detail.email,
      name: detail.name,
      phone: detail.phone,
      document: detail.document,
      branchId: detail.branchId,
      status: detail.status,
    };
  }

  private rethrowUniqueConflict(error: unknown): void {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        'Member email or document already exists in tenant',
      );
    }
  }
}
