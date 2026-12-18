import { PrismaService } from '../prisma/prisma.service';
import { ActivityService } from './activity.service';

describe('ActivityService', () => {
  const prisma = {
    activityDaily: { upsert: jest.fn() },
    tenant: { findUnique: jest.fn() },
  };
  const service = new ActivityService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('acumula dos peticiones iguales en un solo upsert', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ id: 't1' });
    await service.record({ surface: 'PUBLIC_WEB', actor: 'ANON', slug: 'pulso' });
    await service.record({ surface: 'PUBLIC_WEB', actor: 'ANON', slug: 'pulso' });
    await service.flush();

    expect(prisma.activityDaily.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.activityDaily.upsert.mock.calls[0][0].create).toMatchObject({
      tenantId: 't1',
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      requests: 2,
    });
  });

  it('descarta el slug desconocido y no escribe nada', async () => {
    prisma.tenant.findUnique.mockResolvedValue(null);
    await service.record({ surface: 'PUBLIC_WEB', actor: 'ANON', slug: 'nope' });
    await service.flush();

    expect(prisma.activityDaily.upsert).not.toHaveBeenCalled();
  });
});
