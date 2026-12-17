import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AgentUsageService } from './agent-usage.service';

const from = '2026-12-01T00:00:00-03:00';
const to = '2027-01-01T00:00:00-03:00';
const token = 'x'.repeat(32);
const item = {
  model: 'model-a',
  outcome: 'ok',
  turns: 2,
  turnsWithInputTokens: 2,
  turnsWithOutputTokens: 2,
  inputTokens: 30,
  outputTokens: 10,
  durationMs: 1200,
};

function response(items: unknown[]) {
  return new Response(JSON.stringify({ items }), { status: 200 });
}

describe('AgentUsageService', () => {
  const priorUrl = process.env.AGENT_RUNTIME_USAGE_URL;
  const priorToken = process.env.RUNTIME_USAGE_QUERY_TOKEN;
  const prisma = { staffUser: { findMany: jest.fn() } };
  const service = new AgentUsageService(prisma as unknown as PrismaService);

  beforeEach(() => {
    process.env.AGENT_RUNTIME_USAGE_URL =
      'https://runtime.example/internal/usage/query';
    process.env.RUNTIME_USAGE_QUERY_TOKEN = token;
    prisma.staffUser.findMany.mockReset();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    if (priorUrl === undefined) delete process.env.AGENT_RUNTIME_USAGE_URL;
    else process.env.AGENT_RUNTIME_USAGE_URL = priorUrl;
    if (priorToken === undefined) delete process.env.RUNTIME_USAGE_QUERY_TOKEN;
    else process.env.RUNTIME_USAGE_QUERY_TOKEN = priorToken;
  });

  it('queries only composed staff IDs for the tenant and requested range', async () => {
    prisma.staffUser.findMany.mockResolvedValue([
      { id: 'staff-1' },
      { id: 'staff-2' },
    ]);
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(response([item]));

    const result = await service.getTenantUsage('tenant-1', from, to);

    expect(prisma.staffUser.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1' },
      select: { id: true },
    });
    expect(fetch).toHaveBeenCalledWith(
      'https://runtime.example/internal/usage/query',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userIds: [
            JSON.stringify(['tenant-1', 'STAFF', 'staff-1']),
            JSON.stringify(['tenant-1', 'STAFF', 'staff-2']),
          ],
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
        }),
      }),
    );
    expect(result).toEqual({
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      items: [item],
    });
  });

  it('skips Runtime when a tenant has no staff', async () => {
    prisma.staffUser.findMany.mockResolvedValue([]);
    const fetch = jest.spyOn(globalThis, 'fetch');

    await expect(service.getTenantUsage('tenant-1', from, to)).resolves.toEqual(
      {
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
        items: [],
      },
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('batches tenants with more than Runtime’s 1000-user limit and combines totals', async () => {
    prisma.staffUser.findMany.mockResolvedValue(
      Array.from({ length: 1001 }, (_, id) => ({ id: `staff-${id}` })),
    );
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response([item]))
      .mockResolvedValueOnce(response([{ ...item, turns: 1, inputTokens: 5 }]));

    const result = await service.getTenantUsage('tenant-1', from, to);

    const firstBody = JSON.parse(fetch.mock.calls[0][1]?.body as string) as {
      userIds: string[];
    };
    const secondBody = JSON.parse(fetch.mock.calls[1][1]?.body as string) as {
      userIds: string[];
    };
    expect(firstBody.userIds).toHaveLength(1000);
    expect(secondBody.userIds).toHaveLength(1);
    expect(result.items).toEqual([
      {
        ...item,
        turns: 3,
        inputTokens: 35,
        turnsWithInputTokens: 4,
        turnsWithOutputTokens: 4,
        outputTokens: 20,
        durationMs: 2400,
      },
    ]);
  });

  it('rejects invalid or overlong ranges before querying Runtime', async () => {
    await expect(
      service.getTenantUsage('tenant-1', to, from),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getTenantUsage(
        'tenant-1',
        '2025-01-01T00:00:00Z',
        '2027-01-01T00:00:00Z',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.staffUser.findMany).not.toHaveBeenCalled();
  });

  it('rejects malformed Runtime responses and does not query without a secret', async () => {
    prisma.staffUser.findMany.mockResolvedValue([{ id: 'staff-1' }]);
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(response([{ ...item, turns: -1 }]));
    await expect(
      service.getTenantUsage('tenant-1', from, to),
    ).rejects.toBeInstanceOf(BadGatewayException);

    process.env.RUNTIME_USAGE_QUERY_TOKEN = 'short';
    await expect(
      service.getTenantUsage('tenant-1', from, to),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
