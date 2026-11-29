import { Prisma } from '@prisma/client';
import { MembersService } from './members.service';

describe('MembersService customer surface', () => {
  it('selects and returns contact fields only, without Club data', async () => {
    const memberFindMany = jest.fn().mockResolvedValue([
      {
        id: 'customer-1',
        email: 'buyer@example.test',
        name: 'Buyer',
        phone: '123',
        createdAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    const service = new MembersService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ id: 'tenant-1' }) },
        member: {
          findMany: memberFindMany,
          count: jest.fn().mockResolvedValue(1),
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

    await expect(service.listCustomers('tenant-1')).resolves.toMatchObject({
      items: [
        {
          id: 'customer-1',
          email: 'buyer@example.test',
          name: 'Buyer',
          phone: '123',
        },
      ],
      total: 1,
    });
    expect(memberFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          createdAt: true,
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
