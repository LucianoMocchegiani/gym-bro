import { PrismaService } from '../prisma/prisma.service';
import { ActivityService } from './activity.service';

type UpsertArgs = {
  where: Record<string, unknown>;
  create: {
    tenantId: string;
    day: Date;
    surface: string;
    actor: string;
    requests: number;
  };
  update: unknown;
};

describe('ActivityService', () => {
  const upsert = jest.fn<Promise<unknown>, [UpsertArgs]>();
  const findUnique = jest.fn<Promise<{ id: string } | null>, [unknown]>();
  const prisma = {
    activityDaily: { upsert },
    tenant: { findUnique },
  };
  const service = new ActivityService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('acumula dos peticiones iguales en un solo upsert', async () => {
    findUnique.mockResolvedValue({ id: 't1' });
    await service.record({
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      slug: 'pulso',
    });
    await service.record({
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      slug: 'pulso',
    });
    await service.flush();

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][0].create).toMatchObject({
      tenantId: 't1',
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      requests: 2,
    });
  });

  it('descarta el slug desconocido y no escribe nada', async () => {
    findUnique.mockResolvedValue(null);
    await service.record({
      surface: 'PUBLIC_WEB',
      actor: 'ANON',
      slug: 'nope',
    });
    await service.flush();

    expect(upsert).not.toHaveBeenCalled();
  });
});
