import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  ParseUUIDPipe,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WebhookPaymentService } from './webhook-payment.service';
import { MpWebhookProcessResult } from './payment.types';
import {
  readMpWebhookSecrets,
  verifyMpSignature,
} from './mp-webhook-signature';

/**
 * Webhooks de pago (Mercado Pago).
 *
 * @remarks Sin JWT. `tenantId` en query (notification_url de Preference).
 * Si `MP_WEBHOOK_SECRET` está configurado, exige `x-signature` válido.
 */
@Controller('webhooks/payment')
export class PaymentWebhookController {
  private readonly logger = new Logger(PaymentWebhookController.name);

  constructor(
    private readonly webhookPayment: WebhookPaymentService,
    private readonly config: ConfigService,
  ) {
    if (readMpWebhookSecrets(this.config).length === 0) {
      this.logger.warn(
        '[mp-webhook-unverified] MP_WEBHOOK_SECRET vacío: las notificaciones de pago no se verifican',
      );
    }
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  async handle(
    @Query('tenantId', ParseUUIDPipe) tenantId: string,
    @Query('topic') topic: string | undefined,
    @Query('id') id: string | undefined,
    @Query('data.id') dataIdQuery: string | undefined,
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Body()
    body: {
      type?: string;
      action?: string;
      data?: { id?: string | number };
      topic?: string;
      id?: string | number;
    },
  ): Promise<MpWebhookProcessResult> {
    const secrets = readMpWebhookSecrets(this.config);
    if (secrets.length > 0) {
      const dataId = body?.data?.id ?? dataIdQuery ?? id ?? body?.id ?? null;
      const ok = verifyMpSignature({
        signature,
        requestId,
        dataId: dataId === null ? null : String(dataId),
        secrets,
      });
      if (!ok) {
        this.logger.warn(`Webhook tenant=${tenantId} con firma inválida`);
        throw new UnauthorizedException('Invalid Mercado Pago signature');
      }
    }

    return this.webhookPayment.handleNotification(tenantId, body ?? {}, {
      topic,
      id,
    });
  }
}
