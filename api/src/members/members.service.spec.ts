import { Prisma } from '@prisma/client';
import { MembersService } from './members.service';

interface ContractClause {
  status: string;
  contractType: string;
  startsAt: { lte: Date };
  OR: unknown;
}

interface ListArgs {
  where: {
    contracts?: { some?: ContractClause; none?: ContractClause };
    accessAttempts?: unknown;
  };
}

const findManyMock = () =>
  jest.fn<Promise<unknown[]>, [ListArgs]>().mockResolvedValue([]);
const groupByMock = () =>
  jest
    .fn<Promise<unknown[]>, [Record<string, unknown>]>()
    .mockResolvedValue([]);

function listService(memberFindMany = findManyMock()) {
  const groupBy = groupByMock();
  const service = new MembersService(
    {
      tenant: { findUnique: jest.fn().mockResolvedValue({ id: 'tenant-1' }) },
      member: {
        findMany: memberFindMany,
        count: jest.fn().mockResolvedValue(0),
      },
      accessAttempt: { groupBy },
      $transaction: jest.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, groupBy };
}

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
        accessAttempt: { groupBy: jest.fn().mockResolvedValue([]) },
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

  it('filters by current contract (some/none) with vigencia dates', async () => {
    const some = findManyMock();
    const { service } = listService(some);

    await service.list('tenant-1', { contract: 'CURRENT' });
    await service.list('tenant-1', { contract: 'NONE' });

    const someWhere = some.mock.calls[0][0].where.contracts;
    const noneWhere = some.mock.calls[1][0].where.contracts;
    for (const clause of [someWhere?.some, noneWhere?.none]) {
      expect(clause).toMatchObject({
        status: 'ACTIVE',
        contractType: 'MEMBER',
      });
      expect(clause?.startsAt.lte).toBeInstanceOf(Date);
      expect(typeof clause?.OR).toBe('object');
      expect(JSON.stringify(clause?.OR)).toContain('"endsAt":null');
    }
  });

  it('filters members without an ALLOWED access since lastAccessBefore (BA day start)', async () => {
    const memberFindMany = findManyMock();
    const { service } = listService(memberFindMany);

    await service.list('tenant-1', { lastAccessBefore: '2026-11-20' });

    expect(memberFindMany.mock.calls[0][0].where.accessAttempts).toEqual({
      none: {
        result: 'ALLOWED',
        createdAt: { gte: new Date('2026-11-20T03:00:00.000Z') },
      },
    });
  });

  it('exposes lastAccessAt from the max ALLOWED attempt of the page', async () => {
    const member = {
      id: 'member-1',
      tenantId: 'tenant-1',
      email: 'a@b.test',
      name: 'A',
      phone: null,
      document: null,
      imageUrl: null,
      branchId: null,
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    };
    const memberFindMany = findManyMock().mockResolvedValue([member]);
    const { service, groupBy } = listService(memberFindMany);
    const seen = new Date('2026-11-10T12:00:00.000Z');
    groupBy.mockResolvedValue([
      { memberId: 'member-1', _max: { createdAt: seen } },
      { memberId: null, _max: { createdAt: null } },
    ]);

    const result = await service.list('tenant-1', {});

    expect(groupBy.mock.calls[0][0]).toMatchObject({
      by: ['memberId'],
      where: { tenantId: 'tenant-1', result: 'ALLOWED' },
    });
    expect(result.items[0].lastAccessAt).toEqual(seen);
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
