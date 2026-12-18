import { createHmac, timingSafeEqual } from 'crypto';
import type { ConfigService } from '@nestjs/config';

/** Anti-replay: una firma con `ts` más viejo que esto se rechaza. */
export const MP_SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Claves secretas del webhook de MP (panel de la app → Webhooks).
 *
 * @remarks `MP_WEBHOOK_SECRET` acepta varias separadas por coma: la de la app
 * OAuth de Faciliter y la de la app de `admin` (cuenta MP propia).
 */
export function readMpWebhookSecrets(config: ConfigService): string[] {
  const raw = config.get<string>('MP_WEBHOOK_SECRET') ?? '';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseSignature(
  header: string | undefined,
): { ts: number; v1: string } | null {
  if (!header) return null;
  const parts = header.split(',').map((p) => p.trim());
  const ts = parts.find((p) => p.startsWith('ts='))?.slice(3);
  const v1 = parts.find((p) => p.startsWith('v1='))?.slice(3);
  if (!ts || !v1 || !/^\d+$/.test(ts) || !/^[0-9a-f]{64}$/i.test(v1)) {
    return null;
  }
  return { ts: Number(ts), v1 };
}

/**
 * Valida el header `x-signature` de una notificación de MP.
 *
 * @remarks manifest = `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, con
 * `data.id` en minúsculas y el par omitido si el valor no vino en la
 * notificación. v1 = HMAC-SHA256(manifest, clave secreta) en hex.
 */
export function verifyMpSignature(input: {
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string | null;
  secrets: string[];
  nowSeconds?: number;
}): boolean {
  const parsed = parseSignature(input.signature);
  if (!parsed) return false;
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - parsed.ts) > MP_SIGNATURE_TOLERANCE_SECONDS) return false;

  const manifest =
    (input.dataId ? `id:${input.dataId.toLowerCase()};` : '') +
    (input.requestId ? `request-id:${input.requestId};` : '') +
    `ts:${parsed.ts};`;
  const received = Buffer.from(parsed.v1, 'hex');

  return input.secrets.some((secret) => {
    const candidate = createHmac('sha256', secret).update(manifest).digest();
    return (
      candidate.length === received.length &&
      timingSafeEqual(candidate, received)
    );
  });
}
