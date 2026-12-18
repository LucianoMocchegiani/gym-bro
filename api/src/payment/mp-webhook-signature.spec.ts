import { createHmac } from 'crypto';
import {
  readMpWebhookSecrets,
  verifyMpSignature,
  MP_SIGNATURE_TOLERANCE_SECONDS,
} from './mp-webhook-signature';

const SECRET = 'test-secret';
const NOW = 1704908010;

function sign(manifest: string, secret = SECRET): string {
  return createHmac('sha256', secret).update(manifest).digest('hex');
}

function header(v1: string, ts = NOW): string {
  return `ts=${ts},v1=${v1}`;
}

describe('verifyMpSignature', () => {
  const dataId = '25000';
  const requestId = 'bb56a2f1-6aae-46ac-982e-9dcd3581d08e';
  const manifest = `id:${dataId};request-id:${requestId};ts:${NOW};`;

  it('acepta la firma correcta del manifest', () => {
    expect(
      verifyMpSignature({
        signature: header(sign(manifest)),
        requestId,
        dataId,
        secrets: [SECRET],
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });

  it('usa data.id en minúsculas', () => {
    const upper = 'AB-123';
    const m = `id:${upper.toLowerCase()};request-id:${requestId};ts:${NOW};`;
    expect(
      verifyMpSignature({
        signature: header(sign(m)),
        requestId,
        dataId: upper,
        secrets: [SECRET],
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });

  it('omite el par que no vino en la notificación', () => {
    const m = `ts:${NOW};`;
    expect(
      verifyMpSignature({
        signature: header(sign(m)),
        requestId: undefined,
        dataId: null,
        secrets: [SECRET],
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });

  it('rechaza una firma de otro secret', () => {
    expect(
      verifyMpSignature({
        signature: header(sign(manifest, 'otro')),
        requestId,
        dataId,
        secrets: [SECRET],
        nowSeconds: NOW,
      }),
    ).toBe(false);
  });

  it('rechaza si cambia el data.id', () => {
    expect(
      verifyMpSignature({
        signature: header(sign(manifest)),
        requestId,
        dataId: '99999',
        secrets: [SECRET],
        nowSeconds: NOW,
      }),
    ).toBe(false);
  });

  it('rechaza una firma vieja (anti-replay)', () => {
    expect(
      verifyMpSignature({
        signature: header(sign(manifest)),
        requestId,
        dataId,
        secrets: [SECRET],
        nowSeconds: NOW + MP_SIGNATURE_TOLERANCE_SECONDS + 1,
      }),
    ).toBe(false);
  });

  it('rechaza header ausente o mal formado', () => {
    for (const signature of [undefined, '', 'ts=1', 'v1=abc', 'ts=x,v1=abc']) {
      expect(
        verifyMpSignature({
          signature,
          requestId,
          dataId,
          secrets: [SECRET],
          nowSeconds: NOW,
        }),
      ).toBe(false);
    }
  });

  it('acepta si la firma corresponde a cualquiera de las claves', () => {
    expect(
      verifyMpSignature({
        signature: header(sign(manifest, 'otra-app')),
        requestId,
        dataId,
        secrets: [SECRET, 'otra-app'],
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });
});

describe('readMpWebhookSecrets', () => {
  it('separa por coma e ignora vacíos', () => {
    const config = {
      get: (key: string) =>
        key === 'MP_WEBHOOK_SECRET' ? ' a , , b ' : undefined,
    } as never;
    expect(readMpWebhookSecrets(config)).toEqual(['a', 'b']);
  });

  it('devuelve lista vacía si no está configurado', () => {
    const config = { get: () => undefined } as never;
    expect(readMpWebhookSecrets(config)).toEqual([]);
  });
});
