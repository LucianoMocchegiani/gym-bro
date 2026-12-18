import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlatformTenantGuard } from '../auth/guards/platform-tenant.guard';
import { ActivityService } from './activity.service';
import { ActivityQueryDto } from './dto/activity-query.dto';
import { ActivityRow } from './activity.types';

/** Lectura de la actividad por tenant para el staff de plataforma. */
@Controller('tenants/platform/activity')
export class ActivityPlatformController {
  constructor(private readonly activity: ActivityService) {}

  @UseGuards(JwtAuthGuard, PlatformTenantGuard)
  @Get()
  list(@Query() query: ActivityQueryDto): Promise<ActivityRow[]> {
    return this.activity.list(query.from, query.to);
  }
}
