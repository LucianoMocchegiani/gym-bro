import { Request } from 'express';

/** Tope por minuto de intentos de login/registro desde una misma IP. */
export const LOGIN_LIMIT_PER_MINUTE = 10;
/** Tope por minuto de eventos de publicidad desde una misma IP. */
export const AD_EVENT_LIMIT_PER_MINUTE = 60;
/** Tope por minuto de peticiones autenticadas de un mismo usuario. */
export const AUTHENTICATED_LIMIT_PER_MINUTE = 300;

/** Ventana del contador. */
export const RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Rutas de login/registro (sin JWT). Llegan desde el browser del visitante:
 * acá la IP identifica a alguien. Las páginas públicas no están acá porque las
 * llama el SSR de Next desde la IP del contenedor `web` (ver activity).
 */
const LOGIN_ROUTES =
  /^\/api\/auth\/(?:staff\/login|member\/login|identity\/login|identity\/register|google|apple|staff\/[^/]+\/google|from-cookie)$/;

/** Agrupa IPv6 por /64: el visitante puede rotar direcciones sueltas del mismo prefijo. */
export function normalizeIp(address: string): string {
  const ip = address
    .trim()
    .replace(/^::ffff:/i, '')
    .toLowerCase();
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [
        ...headParts,
        ...Array<string>(
          Math.max(0, 8 - headParts.length - tailParts.length),
        ).fill('0'),
        ...tailParts,
      ]
    : headParts;
  return groups.slice(0, 4).join(':');
}

/**
 * IP del visitante: la última entrada de X-Forwarded-For (la agrega Traefik;
 * la primera la elige el cliente).
 */
export function clientIp(req: Request): string {
  const header = req.headers['x-forwarded-for'];
  const raw = Array.isArray(header) ? header.join(',') : header;
  const last = raw
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();
  return normalizeIp(last ?? req.ip ?? req.socket?.remoteAddress ?? 'unknown');
}

export type RateLimitRule = { key: string; limit: number };

/**
 * A qué bucket va la petición y con qué tope.
 *
 * @remarks Devuelve `null` cuando no se limita: rutas públicas de la vidriera
 * (SSR con IP del contenedor web), health y webhooks de pago.
 */
export function rateLimitRule(
  req: Request,
  user?: { userId: string },
): RateLimitRule | null {
  if (req.method === 'POST') {
    if (LOGIN_ROUTES.test(req.path)) {
      return {
        key: `login:${clientIp(req)}`,
        limit: LOGIN_LIMIT_PER_MINUTE,
      };
    }
    if (req.path === '/api/ads/events') {
      return {
        key: `ads:${clientIp(req)}`,
        limit: AD_EVENT_LIMIT_PER_MINUTE,
      };
    }
  }
  if (user) {
    return {
      key: `user:${user.userId}`,
      limit: AUTHENTICATED_LIMIT_PER_MINUTE,
    };
  }
  return null;
}
