import { Prisma } from '@prisma/client';
import { MembersService } from './members.service';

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
