import { Request } from 'express';
import { clientIp, normalizeIp, rateLimitRule } from './rate-limit';
import { RateLimitService } from './rate-limit.service';

function req(partial: {
  method?: string;
  path: string;
  ip?: string;
  xff?: string;
}): Request {
  return {
    method: partial.method ?? 'GET',
    path: partial.path,
    headers: partial.xff ? { 'x-forwarded-for': partial.xff } : {},
    ip: partial.ip,
    socket: {},
  } as unknown as Request;
}

describe('rateLimitRule', () => {
  it('limita login por IP usando la última entrada de X-Forwarded-For', () => {
    expect(
      rateLimitRule(
        req({
          method: 'POST',
          path: '/api/auth/staff/login',
          xff: '1.2.3.4, 10.0.0.9',
        }),
      ),
    ).toEqual({ key: 'login:10.0.0.9', limit: 10 });
    expect(
      rateLimitRule(
        req({ method: 'POST', path: '/api/auth/google', ip: '::ffff:5.6.7.8' }),
      ),
    ).toEqual({ key: 'login:5.6.7.8', limit: 10 });
    expect(
      rateLimitRule(
        req({ method: 'POST', path: '/api/auth/staff/abc/google' }),
      ),
    ).toMatchObject({ limit: 10 });
  });

  it('limita eventos de publicidad por IP', () => {
    expect(
      rateLimitRule(
        req({ method: 'POST', path: '/api/ads/events', ip: '5.6.7.8' }),
      ),
    ).toEqual({ key: 'ads:5.6.7.8', limit: 60 });
  });

  it('limita por usuario autenticado sin importar la IP', () => {
    expect(
      rateLimitRule(req({ path: '/api/members', ip: '5.6.7.8' }), {
        userId: 'u1',
      }),
    ).toEqual({ key: 'user:u1', limit: 300 });
  });

  it('no limita la vidriera pública, health ni webhooks', () => {
    expect(
      rateLimitRule(req({ path: '/api/public/tenants/by-slug/pulso/packs' })),
    ).toBeNull();
    expect(rateLimitRule(req({ path: '/api/health' }))).toBeNull();
    expect(
      rateLimitRule(req({ method: 'POST', path: '/api/webhooks/payment' })),
    ).toBeNull();
  });
});

describe('clientIp', () => {
  it('agrupa IPv6 por /64 y saca ::ffff:', () => {
    expect(normalizeIp('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
    expect(normalizeIp('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(clientIp(req({ path: '/x', xff: 'a, ::ffff:1.2.3.4' }))).toBe(
      '1.2.3.4',
    );
  });
});

describe('RateLimitService', () => {
  it('deja pasar hasta el tope y después bloquea', () => {
    const service = new RateLimitService();
    expect(service.allow('k', 2)).toBe(true);
    expect(service.allow('k', 2)).toBe(true);
    expect(service.allow('k', 2)).toBe(false);
    expect(service.retryAfterSeconds('k')).toBeGreaterThanOrEqual(1);
    expect(service.allow('otro', 1)).toBe(true);
  });
});
