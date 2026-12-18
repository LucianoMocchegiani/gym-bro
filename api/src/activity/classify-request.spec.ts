import { classifyRequest } from './classify-request';

describe('classifyRequest', () => {
  it('cuenta staff como DASHBOARD y afiliado como PORTAL', () => {
    expect(
      classifyRequest('/api/members', { profileType: 'STAFF', tenantId: 't1' }),
    ).toEqual({ surface: 'DASHBOARD', actor: 'STAFF', tenantId: 't1' });
    expect(
      classifyRequest('/api/reservations', {
        profileType: 'MEMBER',
        tenantId: 't1',
      }),
    ).toEqual({ surface: 'PORTAL', actor: 'MEMBER', tenantId: 't1' });
  });

  it('cuenta la vidriera pública anónima y resuelve el slug', () => {
    expect(classifyRequest('/api/public/tenants/by-slug/pulso/packs')).toEqual({
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      slug: 'pulso',
    });
    expect(classifyRequest('/api/public/tenants/by-slug/pulso')).toEqual({
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      slug: 'pulso',
    });
    expect(classifyRequest('/api/ads/serve/pulso/GYM_SITE')).toEqual({
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      slug: 'pulso',
    });
  });

  it('ignora health, auth, plataforma y la landing (sin tenant)', () => {
    expect(classifyRequest('/api/health')).toBeNull();
    expect(classifyRequest('/api/auth/login')).toBeNull();
    expect(classifyRequest('/api/public/platform/packs')).toBeNull();
    expect(classifyRequest('/api/tenants/platform/kpis')).toBeNull();
    expect(
      classifyRequest('/api/tenants', { profileType: 'IDENTITY' }),
    ).toBeNull();
  });
});
