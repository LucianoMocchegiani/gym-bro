import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { REPORT_PERIODS, resolveReportYmd } from '../dates.js';
import { gymbroGet } from '../gymbro-client.js';
import {
  asArray,
  asRecord,
  compact,
  pickNumber,
  pickString,
  take,
  toolFromGymbro,
} from '../slim.js';

function slimReportMove(value: unknown): Record<string, unknown> | null {
  const row = asRecord(value);
  if (!row) {
    return null;
  }
  return {
    amount: pickNumber(row, 'amount'),
    method: pickString(row, 'method'),
    kind: pickString(row, 'kind'),
    category: pickString(row, 'category'),
    memberName: pickString(row, 'memberName'),
    billedTenantName: pickString(row, 'billedTenantName'),
    createdAt: row.createdAt ?? null,
  };
}

export const REPORT_SERIES_GRANULARITIES = [
  'day',
  'week',
  'month',
  'year',
] as const;

const MAX_SERIES_BUCKETS = 60;

function slimBucket(value: unknown): Record<string, unknown> | null {
  const row = asRecord(value);
  if (!row) {
    return null;
  }
  return {
    bucket: pickString(row, 'bucket'),
    income: pickNumber(row, 'income'),
    refunded: pickNumber(row, 'refunded'),
    net: pickNumber(row, 'net'),
  };
}

export function reportSummaryQuery(
  range: { from: string; to: string },
  memberId?: string,
): Record<string, string> {
  return {
    from: range.from,
    to: range.to,
    ...(memberId === undefined ? {} : { memberId }),
  };
}

export function reportSeriesQuery(
  range: { from: string; to: string },
  granularity: (typeof REPORT_SERIES_GRANULARITIES)[number],
): Record<string, string> {
  return { ...reportSummaryQuery(range), granularity };
}

async function getReportSeries(
  granularity: (typeof REPORT_SERIES_GRANULARITIES)[number],
  period?: (typeof REPORT_PERIODS)[number],
  from?: string,
  to?: string,
) {
  return toolFromGymbro(async () => {
    const range = resolveReportYmd({ period, from, to });
    const raw = await gymbroGet(
      '/api/reports/series',
      reportSeriesQuery(range, granularity),
    );
    const body = asRecord(raw) ?? {};
    const buckets = compact(asArray(body.buckets).map(slimBucket));
    const shown = take(buckets, MAX_SERIES_BUCKETS);
    return {
      period: range.period,
      from: range.from,
      to: range.to,
      timezone: 'America/Argentina/Buenos_Aires',
      granularity,
      bucketCount: buckets.length,
      buckets: shown,
      ...(buckets.length > shown.length
        ? { truncated: `Se muestran ${shown.length} de ${buckets.length} baldes: acotá el rango o usá una granularidad más grande.` }
        : {}),
      links: [{ href: '/dashboard/reportes', label: 'Reportes' }],
    };
  });
}

async function getReportSummary(
  period?: (typeof REPORT_PERIODS)[number],
  from?: string,
  to?: string,
  memberId?: string,
) {
  return toolFromGymbro(async () => {
    const range = resolveReportYmd({ period, from, to });
    const raw = await gymbroGet(
      '/api/reports/summary',
      reportSummaryQuery(range, memberId),
    );
    const body = asRecord(raw) ?? {};
    const members = asRecord(body.members);
    const contracts = asRecord(body.contracts);
    const income = asRecord(body.income);
    const byMethod = income ? asRecord(income.byMethod) : null;
    return {
      period: range.period,
      from: range.from,
      to: range.to,
      timezone: 'America/Argentina/Buenos_Aires',
      members: members
        ? {
            active: members.active ?? null,
            suspended: members.suspended ?? null,
            inactive: members.inactive ?? null,
          }
        : null,
      contracts: contracts
        ? {
            active: contracts.active ?? null,
            expired: contracts.expired ?? null,
            cancelled: contracts.cancelled ?? null,
          }
        : null,
      income: income
        ? {
            totalApproved: income.totalApproved ?? null,
            totalRefunded: income.totalRefunded ?? null,
            totalDiscounts: income.totalDiscounts ?? null,
            transactionCount: income.transactionCount ?? null,
            byMethod: byMethod
              ? {
                  CASH: byMethod.CASH ?? null,
                  TRANSFER: byMethod.TRANSFER ?? null,
                  MP: byMethod.MP ?? null,
                }
              : null,
          }
        : null,
      movements: take(
        compact(asArray(income?.transactions).map(slimReportMove)),
        15,
      ),
      links: [{ href: '/dashboard/reportes', label: 'Reportes' }],
    };
  });
}

/**
 * Resumen de reportes (lectura). Nest: `reports.read`.
 */
export function registerReportsTools(
  server: McpServer,
  options: { includeMemberReports?: boolean } = {},
): void {
  server.registerTool(
    'get_reports_summary',
    {
      title: 'Resumen general de reportes',
      description:
        'Consulta ingresos, devoluciones, descuentos y movimientos de todo el tenant, sin filtrar por afiliado; incluye el snapshot actual de afiliados y contratos del tenant. Usá esta herramienta para reportes generales. Si el usuario pide el reporte de un afiliado específico, usá get_member_reports_summary. Si no precisó período, omití period y from/to: se usa el mes calendario actual en horario de Buenos Aires. Si precisa un período, pasá period (today, yesterday, this_week, last_week, this_month, last_month, this_year) o from/to YYYY-MM-DD; from/to prevalecen sobre period. Para comparar meses, llamá dos veces. No cobra.',
      inputSchema: {
        period: z
          .enum(REPORT_PERIODS)
          .optional()
          .describe(
            'Atajo BA. last_month = mes calendario anterior completo. Se ignora si mandás from/to.',
          ),
        from: z.string().optional().describe('Inicio YYYY-MM-DD (BA).'),
        to: z.string().optional().describe('Fin YYYY-MM-DD (BA).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ period, from, to }) => getReportSummary(period, from, to),
  );

  server.registerTool(
    'get_reports_series',
    {
      title: 'Serie de ingresos por período',
      description:
        'Devuelve los ingresos, devoluciones y neto de todo el tenant separados en baldes (día, semana, mes o año) para un rango: sirve para comparar semanas, meses o años en una sola consulta. Usala cuando pregunten cómo viene un período o comparaciones; para un período puntual alcanza get_reports_summary (y get_member_reports_summary si es un afiliado). Si no precisó período, omití period y from/to: se usa el mes calendario actual en horario de Buenos Aires. Si precisa un período, pasá period (today, yesterday, this_week, last_week, this_month, last_month, this_year) o from/to YYYY-MM-DD; from/to prevalecen sobre period. Los baldes salen de la misma fuente que get_reports_summary: la suma cierra con el total. Semana = lunes a domingo. No cobra.',
      inputSchema: {
        granularity: z
          .enum(REPORT_SERIES_GRANULARITIES)
          .describe('Tamaño del balde: day, week, month o year.'),
        period: z
          .enum(REPORT_PERIODS)
          .optional()
          .describe(
            'Atajo BA. last_month = mes calendario anterior completo. Se ignora si mandás from/to.',
          ),
        from: z.string().optional().describe('Inicio YYYY-MM-DD (BA).'),
        to: z.string().optional().describe('Fin YYYY-MM-DD (BA).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ granularity, period, from, to }) =>
      getReportSeries(granularity, period, from, to),
  );

  if (options.includeMemberReports !== false) {
    server.registerTool(
      'get_member_reports_summary',
      {
        title: 'Resumen de reportes de un afiliado',
        description:
          'Consulta ingresos, devoluciones, descuentos y movimientos filtrados por un afiliado específico; los conteos de afiliados y contratos del resultado siguen siendo el snapshot actual de todo el tenant. memberId es obligatorio: si el usuario menciona al afiliado por nombre, primero buscálo con search_members y usá el id de una coincidencia clara. Si hay varios posibles, preguntá cuál; nunca inventes un id. Si no precisó período, omití period y from/to: se usa el mes calendario actual en horario de Buenos Aires. Si precisa un período, pasá period (today, yesterday, this_week, last_week, this_month, last_month, this_year) o from/to YYYY-MM-DD; from/to prevalecen sobre period. Para comparar meses, llamá dos veces. No cobra.',
        inputSchema: {
          period: z
            .enum(REPORT_PERIODS)
            .optional()
            .describe(
              'Atajo BA. last_month = mes calendario anterior completo. Se ignora si mandás from/to.',
            ),
          from: z.string().optional().describe('Inicio YYYY-MM-DD (BA).'),
          to: z.string().optional().describe('Fin YYYY-MM-DD (BA).'),
          memberId: z.string().uuid().describe('UUID real obtenido de search_members.'),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ period, from, to, memberId }) =>
        getReportSummary(period, from, to, memberId),
    );
  }
}
