import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../roles/decorators/require-permission.decorator';
import { CurrentTenant } from '../tenant/decorators/current-tenant.decorator';
import { RequireTenantAuth } from '../tenant/decorators/require-tenant-auth.decorator';
import { AgentUsageQueryDto } from './agent-usage-query.dto';
import { AgentUsageService } from './agent-usage.service';
import { ReportsSummaryQueryDto } from './dto/reports-summary-query.dto';
import { ReportsService } from './reports.service';
import { ReportsSummary } from './reports.types';

/**
 * Reportes mínimos del gym (staff).
 *
 * @remarks E11. Requiere `reports.read`.
 */
@Controller('reports')
@RequireTenantAuth()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly agentUsage: AgentUsageService,
  ) {}

  @Get('ai-usage')
  @RequirePermission('reports.read')
  aiUsage(
    @CurrentTenant() tenantId: string,
    @Query() query: AgentUsageQueryDto,
  ) {
    return this.agentUsage.getTenantUsage(tenantId, query.from, query.to);
  }

  @Get('summary')
  @RequirePermission('reports.read')
  summary(
    @CurrentTenant() tenantId: string,
    @Query() query: ReportsSummaryQueryDto,
  ): Promise<ReportsSummary> {
    return this.reports.getSummary(
      tenantId,
      query.from,
      query.to,
      query.memberId,
    );
  }
}
