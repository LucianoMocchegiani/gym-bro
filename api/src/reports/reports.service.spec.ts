import { ReportsService } from './reports.service';

interface ContractClause {
  status: string;
  contractType: string;
  startsAt: { lte: Date };
  OR: unknown;
}

interface CountArgs {
  where: { contracts?: { none?: ContractClause } };
}

describe('ReportsService.getSummary', () => {
  it('counts a member without current contract using vigencia dates, not just status', async () => {
    const contractCounts: unknown[] = [];
    const memberCount = jest.fn<Promise<number>, [CountArgs]>();
    memberCount.mockResolvedValue(0);
    const service = new ReportsService({
      member: { count: memberCount },
      contract: {
        count: jest.fn((args: unknown) => {
          contractCounts.push(args);
          return Promise.resolve(0);
        }),
      },
      cashMovement: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as never);

    await service.getSummary('tenant-1', '2026-12-01', '2026-12-31');

    const withoutContract = memberCount.mock.calls.find(
      ([args]) => args.where.contracts?.none,
    );
    const none = withoutContract?.[0].where.contracts?.none;
    expect(none).toMatchObject({
      status: 'ACTIVE',
      contractType: 'MEMBER',
    });
    expect(none?.startsAt.lte).toBeInstanceOf(Date);
    expect(JSON.stringify(none?.OR)).toContain('"endsAt":null');
    expect(JSON.stringify(none?.OR)).toContain('"endsAt"');
    expect(contractCounts.length).toBe(4);
  });
});
