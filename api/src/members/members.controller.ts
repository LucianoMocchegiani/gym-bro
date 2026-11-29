import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ContractStatus } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { toAuditActor } from '../audit/to-audit-actor';
import { ListResult } from '../common/list';
import { PlatformPlansService } from '../platform-plans/platform-plans.service';
import { RequirePermission } from '../roles/decorators/require-permission.decorator';
import { CurrentTenant } from '../tenant/decorators/current-tenant.decorator';
import { RequirePlatformModule } from '../tenant/decorators/require-platform-module.decorator';
import { RequireTenantAuth } from '../tenant/decorators/require-tenant-auth.decorator';
import {
  CreateMemberDto,
  ListMembersQueryDto,
  UpdateMemberDto,
  UpdateMemberStatusDto,
} from './dto/member.dto';
import { MembersService } from './members.service';
import { MemberAccountDetail, MemberDetail } from './members.types';

/**
 * Afiliados del gym (staff) y estado de cuenta propio (member).
 *
 * @remarks CU-AFI-001..005 / RN-ROL-007. Credencial SSI: módulo `access`.
 */
@Controller()
@RequireTenantAuth()
@RequirePlatformModule('club')
export class MembersController {
  constructor(
    private readonly membersService: MembersService,
    private readonly platformPlans: PlatformPlansService,
  ) {}

  @Get('members')
  @RequirePlatformModule(['club', 'ecommerce'])
  @RequirePermission('members.read')
  async list(
    @CurrentTenant() tenantId: string,
    @Query() query: ListMembersQueryDto,
  ): Promise<ListResult<MemberDetail>> {
    const hasClub = await this.hasClub(tenantId);
    const result = await this.membersService.list(tenantId, query, hasClub);
    return {
      ...result,
      items: result.items.map((member) => this.presentMember(member, hasClub)),
    };
  }

  @Post('members')
  @HttpCode(HttpStatus.CREATED)
  @RequirePlatformModule(['club', 'ecommerce'])
  @RequirePermission('members.write')
  async create(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateMemberDto,
  ): Promise<MemberDetail> {
    const hasClub = await this.hasClub(tenantId);
    if (!hasClub) this.rejectClubFields(dto);
    return this.presentMember(
      await this.membersService.create(tenantId, dto, toAuditActor(user)),
      hasClub,
    );
  }

  @Get('customers/:customerId/purchases')
  @RequirePlatformModule('ecommerce')
  @RequirePermission('members.read')
  listCustomerPurchases(
    @CurrentTenant() tenantId: string,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.membersService.listCustomerPurchases(tenantId, customerId);
  }

  /**
   * Estado de cuenta del afiliado autenticado (CU-AFI-005).
   *
   * @remarks Default `coverage=current`: solo packs ACTIVE vigentes hoy (DB).
   * Historial completo → `coverage=all` (futuro: historial de compras en app).
   */
  @Get('me/account')
  getMine(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Query('status', new ParseEnumPipe(ContractStatus, { optional: true }))
    contractStatus?: ContractStatus,
    @Query('coverage') coverage?: string,
  ): Promise<MemberAccountDetail> {
    if (user.profileType !== 'MEMBER') {
      throw new ForbiddenException('Member profile required');
    }
    const scope = coverage === 'all' ? 'all' : 'current';
    return this.membersService.getAccount(tenantId, user.userId, {
      contractStatus,
      coverage: scope,
    });
  }

  @Get('members/:memberId/account')
  @RequirePermission('members.read')
  getAccount(
    @CurrentTenant() tenantId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Query('status', new ParseEnumPipe(ContractStatus, { optional: true }))
    contractStatus?: ContractStatus,
    @Query('coverage') coverage?: string,
  ): Promise<MemberAccountDetail> {
    const scope = coverage === 'current' ? 'current' : 'all';
    return this.membersService.getAccount(tenantId, memberId, {
      contractStatus,
      coverage: scope,
    });
  }

  @Get('members/:memberId')
  @RequirePlatformModule(['club', 'ecommerce'])
  @RequirePermission('members.read')
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ): Promise<MemberDetail> {
    const hasClub = await this.hasClub(tenantId);
    return this.presentMember(
      await this.membersService.findOne(tenantId, memberId),
      hasClub,
    );
  }

  @Patch('members/:memberId')
  @RequirePlatformModule(['club', 'ecommerce'])
  @RequirePermission('members.write')
  async update(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: UpdateMemberDto,
  ): Promise<MemberDetail> {
    const hasClub = await this.hasClub(tenantId);
    if (!hasClub) this.rejectClubFields(dto);
    return this.presentMember(
      await this.membersService.update(
        tenantId,
        memberId,
        dto,
        toAuditActor(user),
      ),
      hasClub,
    );
  }

  @Patch('members/:memberId/status')
  @RequirePlatformModule(['club', 'ecommerce'])
  @RequirePermission('members.deactivate')
  async updateStatus(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: UpdateMemberStatusDto,
  ): Promise<MemberDetail> {
    const hasClub = await this.hasClub(tenantId);
    return this.presentMember(
      await this.membersService.updateStatus(
        tenantId,
        memberId,
        dto,
        toAuditActor(user),
      ),
      hasClub,
    );
  }

  @Delete('members/:memberId')
  @RequirePlatformModule(['club', 'ecommerce'])
  @RequirePermission('members.deactivate')
  remove(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: AuthUser,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ): ReturnType<MembersService['remove']> {
    return this.membersService.remove(tenantId, memberId, toAuditActor(user));
  }

  private async hasClub(tenantId: string): Promise<boolean> {
    return (await this.platformPlans.getTenantModules(tenantId)).includes(
      'club',
    );
  }

  private rejectClubFields(dto: {
    document?: string | null;
    imageUrl?: string | null;
    branchId?: string | null;
  }): void {
    if (
      dto.document !== undefined ||
      dto.imageUrl !== undefined ||
      dto.branchId !== undefined
    ) {
      throw new BadRequestException(
        'document, imageUrl y branchId requieren el módulo Club.',
      );
    }
  }

  private presentMember(member: MemberDetail, hasClub: boolean): MemberDetail {
    if (hasClub) return member;
    return { ...member, document: null, imageUrl: null, branchId: null };
  }
}
