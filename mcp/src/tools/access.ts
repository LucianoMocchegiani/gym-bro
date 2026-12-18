import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { gymbroGet } from '../gymbro-client.js';
import {
  asArray,
  asRecord,
  compact,
  pickBool,
  pickString,
  take,
  toolFromGymbro,
} from '../slim.js';

const LIST_SIZE = 15;

function slimAttempt(value: unknown): Record<string, unknown> | null {
  const row = asRecord(value);
  if (!row) {
    return null;
  }
  const id = pickString(row, 'id');
  if (!id) {
    return null;
  }
  return {
    id,
    memberId: pickString(row, 'memberId'),
    memberName: pickString(row, 'memberName'),
    result: pickString(row, 'result'),
    reasonCode: pickString(row, 'reasonCode'),
    channel: pickString(row, 'channel'),
    manualPass: pickBool(row, 'manualPass'),
    createdAt: row.createdAt ?? null,
  };
}

/**
 * Preview de ingreso (C0): mismas RN que la puerta, sin `access_attempts`.
 */
export function registerAccessTools(server: McpServer): void {
  server.registerTool(
    'preview_member_access',
    {
      title: '¿Puede entrar?',
      description:
        'Simula si el afiliado podría ingresar ahora (mismas reglas que la puerta). No registra intento ni marca asistencia. Pasá memberId de search_members.',
      inputSchema: {
        memberId: z.string().uuid().describe('UUID del afiliado'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ memberId }) =>
      toolFromGymbro(async () => {
        const raw = await gymbroGet(`/api/members/${memberId}/access-preview`);
        const body = asRecord(raw) ?? {};
        return {
          allowed: body.allowed === true,
          reasonCode: body.reasonCode ?? null,
          reasonLabel: body.reasonLabel ?? null,
          memberId: body.memberId ?? memberId,
          reservationId: body.reservationId ?? null,
          sessionId: body.sessionId ?? null,
          overdueDays: body.overdueDays ?? null,
          debtToleranceDays: body.debtToleranceDays ?? null,
          links: [{ href: '/dashboard/puerta', label: 'Puerta' }],
        };
      }),
  );

  server.registerTool(
    'list_access_attempts',
    {
      title: 'Intentos de ingreso',
      description:
        'Historial de intentos de ingreso del gym (más recientes primero, máx. 15 filas). Filtros opcionales: memberId (UUID de search_members), result, from/to (YYYY-MM-DD, zona Buenos Aires). No registra ingresos.',
      inputSchema: {
        memberId: z
          .string()
          .uuid()
          .optional()
          .describe('UUID del afiliado (de search_members).'),
        result: z
          .enum(['ALLOWED', 'DENIED'])
          .optional()
          .describe('ALLOWED = entró, DENIED = rechazado.'),
        from: z
          .string()
          .optional()
          .describe('Inicio YYYY-MM-DD (día Buenos Aires).'),
        to: z.string().optional().describe('Fin YYYY-MM-DD (día Buenos Aires).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ memberId, result, from, to }) =>
      toolFromGymbro(async () => {
        const raw = await gymbroGet('/api/access-attempts', {
          page: 1,
          pageSize: LIST_SIZE,
          memberId,
          result,
          from: from?.trim() || undefined,
          to: to?.trim() || undefined,
        });
        const body = asRecord(raw) ?? {};
        const items = take(compact(asArray(body.items).map(slimAttempt)), LIST_SIZE);
        return {
          items,
          total: typeof body.total === 'number' ? body.total : items.length,
          links: [{ href: '/dashboard/puerta', label: 'Puerta' }],
        };
      }),
  );
}
