import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { PlatformTenantGuard } from '../auth/guards/platform-tenant.guard';
import { ActivityPlatformController } from './activity-platform.controller';
import { ActivityInterceptor } from './activity.interceptor';
import { ActivityService } from './activity.service';

@Module({
  imports: [AuthModule],
  controllers: [ActivityPlatformController],
  providers: [
    ActivityService,
    PlatformTenantGuard,
    { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor },
  ],
  exports: [ActivityService],
})
export class ActivityModule {}
