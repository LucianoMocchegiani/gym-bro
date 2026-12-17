import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const MAX_USERS_PER_QUERY = 1000;
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

type UsageItem = {
  model: string;
  outcome: 'ok' | 'aborted' | 'error';
  turns: number;
  turnsWithInputTokens: number;
  turnsWithOutputTokens: number;
  inputTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
};

@Injectable()
export class AgentUsageService {
  constructor(private readonly prisma: PrismaService) {}

  async getTenantUsage(tenantId: string, from: string, to: string) {
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (
      !Number.isFinite(fromDate.getTime()) ||
      !Number.isFinite(toDate.getTime()) ||
      fromDate >= toDate ||
      toDate.getTime() - fromDate.getTime() > MAX_RANGE_MS
    ) {
      throw new BadRequestException('Invalid usage date range');
    }

    const staff = await this.prisma.staffUser.findMany({
      where: { tenantId },
      select: { id: true },
    });
    const userIds = staff.map(({ id }) =>
      JSON.stringify([tenantId, 'STAFF', id]),
    );
    const items = new Map<string, UsageItem>();

    for (let index = 0; index < userIds.length; index += MAX_USERS_PER_QUERY) {
      const batch = userIds.slice(index, index + MAX_USERS_PER_QUERY);
      const batchItems = await this.queryRuntime(batch, fromDate, toDate);
      for (const item of batchItems) {
        const key = `${item.model}\0${item.outcome}`;
        const current = items.get(key);
        if (!current) {
          items.set(key, item);
          continue;
        }
        current.turns += item.turns;
        current.turnsWithInputTokens += item.turnsWithInputTokens;
        current.turnsWithOutputTokens += item.turnsWithOutputTokens;
        current.inputTokens = sumNullable(
          current.inputTokens,
          item.inputTokens,
        );
        current.outputTokens = sumNullable(
          current.outputTokens,
          item.outputTokens,
        );
        current.durationMs += item.durationMs;
      }
    }

    return {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      items: [...items.values()],
    };
  }

  private async queryRuntime(userIds: string[], from: Date, to: Date) {
    if (!userIds.length) return [];
    const url = process.env.AGENT_RUNTIME_USAGE_URL?.trim();
    const token = process.env.RUNTIME_USAGE_QUERY_TOKEN?.trim();
    let endpoint: URL;
    try {
      endpoint = new URL(url ?? '');
    } catch {
      throw new ServiceUnavailableException(
        'Agent Runtime usage is not configured',
      );
    }
    if (
      !token ||
      token.length < 32 ||
      (endpoint.protocol !== 'https:' &&
        endpoint.hostname !== 'localhost' &&
        endpoint.hostname !== '127.0.0.1')
    ) {
      throw new ServiceUnavailableException(
        'Agent Runtime usage is not configured',
      );
    }

    let response: Response;
    try {
      response = await fetch(endpoint.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userIds,
          from: from.toISOString(),
          to: to.toISOString(),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        redirect: 'error',
      });
    } catch {
      throw new ServiceUnavailableException(
        'Agent Runtime usage is unavailable',
      );
    }
    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Agent Runtime usage is unavailable',
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException('Invalid Agent Runtime usage response');
    }
    if (
      !body ||
      typeof body !== 'object' ||
      !Array.isArray((body as { items?: unknown }).items)
    ) {
      throw new BadGatewayException('Invalid Agent Runtime usage response');
    }
    return (body as { items: unknown[] }).items.map(parseUsageItem);
  }
}

function sumNullable(left: number | null, right: number | null): number | null {
  return left === null ? right : right === null ? left : left + right;
}

function parseUsageItem(value: unknown): UsageItem {
  if (!value || typeof value !== 'object') {
    throw new BadGatewayException('Invalid Agent Runtime usage response');
  }
  const item = value as Record<string, unknown>;
  const counts = [
    item.turns,
    item.turnsWithInputTokens,
    item.turnsWithOutputTokens,
    item.durationMs,
  ];
  const tokens = [item.inputTokens, item.outputTokens];
  if (
    typeof item.model !== 'string' ||
    !['ok', 'aborted', 'error'].includes(item.outcome as string) ||
    counts.some(
      (count) =>
        typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0,
    ) ||
    tokens.some(
      (count) =>
        count !== null &&
        (typeof count !== 'number' ||
          !Number.isSafeInteger(count) ||
          count < 0),
    )
  ) {
    throw new BadGatewayException('Invalid Agent Runtime usage response');
  }
  return item as UsageItem;
}
