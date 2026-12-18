import { createHmac } from 'crypto';
import { UnauthorizedException } from '@nestjs/common';

// El service real arrastra @nestjs/schedule (ESM) que jest no transforma.
jest.mock('./webhook-payment.service', () => ({
  WebhookPaymentService: class {},
}));

import { PaymentWebhookController } from './payment-webhook.controller';
import { WebhookPaymentService } from './webhook-payment.service';

const SECRET = 'test-secret';
const TENANT = '00000000-0000-4000-8000-000000000002';

function config(secret: string | undefined): never {
  return { get: () => secret } as never;
}

function controller(secret: string | undefined) {
  const handleNotification = jest.fn().mockResolvedValue({ handled: true });
  const ctrl = new PaymentWebhookController(
    { handleNotification } as unknown as WebhookPaymentService,
    config(secret),
  );
  return { ctrl, handleNotification };
}

function signedHeader(dataId: string, requestId: string, ts: number) {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', SECRET).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

describe('PaymentWebhookController', () => {
  const body = { type: 'payment', data: { id: '25000' } };
  const ts = Math.floor(Date.now() / 1000);

  it('sin MP_WEBHOOK_SECRET procesa sin validar firma', async () => {
    const { ctrl, handleNotification } = controller(undefined);
    await ctrl.handle(
      TENANT,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      body,
    );
    expect(handleNotification).toHaveBeenCalledTimes(1);
  });

  it('con secreto y firma válida procesa', async () => {
    const { ctrl, handleNotification } = controller(SECRET);
    await ctrl.handle(
      TENANT,
      undefined,
      undefined,
      undefined,
      signedHeader('25000', 'req-1', ts),
      'req-1',
      body,
    );
    expect(handleNotification).toHaveBeenCalledTimes(1);
  });

  it('acepta el data.id que viene en la query', async () => {
    const { ctrl, handleNotification } = controller(SECRET);
    await ctrl.handle(
      TENANT,
      undefined,
      undefined,
      '25000',
      signedHeader('25000', 'req-1', ts),
      'req-1',
      {},
    );
    expect(handleNotification).toHaveBeenCalledTimes(1);
  });

  it('con secreto y sin firma o firma inválida rechaza con 401', async () => {
    const { ctrl, handleNotification } = controller(SECRET);
    for (const [signature, requestId] of [
      [undefined, undefined],
      [signedHeader('25000', 'req-1', ts), 'otro-request-id'],
      [signedHeader('99999', 'req-1', ts), 'req-1'],
    ] as const) {
      await expect(
        ctrl.handle(
          TENANT,
          undefined,
          undefined,
          undefined,
          signature,
          requestId,
          body,
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
    expect(handleNotification).not.toHaveBeenCalled();
  });
});
