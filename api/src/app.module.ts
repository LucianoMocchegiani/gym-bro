import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AccessModule } from './access/access.module';
import { AdsModule } from './ads/ads.module';
import { ActivityModule } from './activity/activity.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { PaymentRegisterModule } from './payment-register/payment-register.module';
import { ContractsModule } from './contracts/contracts.module';
import { HealthModule } from './health/health.module';
import { MobileAppModule } from './mobile-app/mobile-app.module';
import { AccountDeletionModule } from './account-deletion/account-deletion.module';
import { MembersModule } from './members/members.module';
import { MemberCatalogModule } from './member-catalog/member-catalog.module';
import { PaymentModule } from './payment/payment.module';
import { DebitModule } from './debit/debit.module';
import { PacksModule } from './packs/packs.module';
import { ProductsModule } from './products/products.module';
import { PlatformPlansModule } from './platform-plans/platform-plans.module';
import { PrismaModule } from './prisma/prisma.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { KuatiaModule } from './kuatia/kuatia.module';
import { ReceiptsModule } from './receipts/receipts.module';
import { RefundsModule } from './refunds/refunds.module';
import { ExpirationsModule } from './expirations/expirations.module';
import { ReportsModule } from './reports/reports.module';
import { RolesModule } from './roles/roles.module';
import { ServicesModule } from './services/services.module';
import { SessionsModule } from './sessions/sessions.module';
import { ReservationsModule } from './reservations/reservations.module';
import { StaffModule } from './staff/staff.module';
import { TenantModule } from './tenant/tenant.module';
import { TenantSettingsModule } from './tenant-settings/tenant-settings.module';
import { TenantSiteModule } from './tenant-site/tenant-site.module';
import { TenantsModule } from './tenants/tenants.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { FileStorageModule } from './file-storage/file-storage.module';
import { FolderModule } from './folder/folder.module';
import { MemberImportModule } from './member-import/member-import.module';
import { ExpensesModule } from './expenses/expenses.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UploadModule } from './upload/upload.module';

/**
 * Módulo raíz del monolito modular GymBro.
 *
 * @remarks Infraestructura: config, Prisma, auth JWT, tenant guard y health.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    TenantModule,
    TenantSettingsModule,
    TenantSiteModule,
    RolesModule,
    StaffModule,
    MembersModule,
    MemberCatalogModule,
    ServicesModule,
    PacksModule,
    ProductsModule,
    PlatformPlansModule,
    ContractsModule,
    KuatiaModule,
    SessionsModule,
    ReservationsModule,
    WaitlistModule,
    PaymentRegisterModule,
    ReceiptsModule,
    PaymentModule,
    DebitModule,
    RefundsModule,
    ExpirationsModule,
    ReportsModule,
    AccessModule,
    TenantsModule,
    AuditModule,
    ActivityModule,
    RateLimitModule,
    HealthModule,
    MobileAppModule,
    AccountDeletionModule,
    FileStorageModule,
    UploadModule,
    FolderModule,
    MemberImportModule,
    ExpensesModule,
    NotificationsModule,
    AdsModule,
  ],
})
export class AppModule {}
