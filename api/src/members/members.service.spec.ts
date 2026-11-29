import { Prisma } from '@prisma/client';
import { MembersService } from './members.service';

describe('MembersService.list', () => {
  it('does not search Club documents for E-commerce-only tenants', async () => {
    const memberFindMany = jest.fn().mockResolvedValue([]);
    const service = new MembersService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ id: 'tenant-1' }) },
        member: {
          findMany: memberFindMany,
          count: jest.fn().mockResolvedValue(0),
        },
        $transaction: jest.fn((operations: Promise<unknown>[]) =>
          Promise.all(operations),
        ),
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.list('tenant-1', { q: 'search' }, false);

    expect(memberFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant-1',
          OR: [
            { email: { contains: 'search', mode: 'insensitive' } },
            { name: { contains: 'search', mode: 'insensitive' } },
            { phone: { contains: 'search', mode: 'insensitive' } },
          ],
        },
      }),
    );
  });
});

describe('MembersService.createFromPaidSignup', () => {
  it('reuses the member when duplicate webhooks race to create it', async () => {
    const memberFindUnique = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'member-1', status: 'ACTIVE' });
    const service = new MembersService(
      {
        member: {
          findUnique: memberFindUnique,
          create: jest.fn().mockRejectedValue(
            new Prisma.PrismaClientKnownRequestError('Unique constraint', {
              code: 'P2002',
              clientVersion: 'test',
            }),
          ),
        },
        identity: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ email: 'buyer@example.test' }),
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.createFromPaidSignup({
        tenantId: 'tenant-1',
        identityId: 'identity-1',
        name: 'Buyer',
        document: '123456',
        phone: null,
      }),
    ).resolves.toBe('member-1');
    expect(memberFindUnique).toHaveBeenCalledTimes(2);
  });
});
