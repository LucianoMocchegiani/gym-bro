import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { jsonResult } from '../slim.js';

const COMMON_CAN_WRITE = [
  'Gastos: cargar y editar (el comprobante se sube en Gastos).',
  'Staff: alta (contraseña temporal), editar datos y asignar roles.',
  'Roles: crear y editar permisos.',
] as const;

const CLUB_CAN_WRITE = [
  'Afiliados: alta (contraseña temporal ChangeMe123!), editar ficha, cambiar estado (activo, suspendido, baja).',
  'Servicios y packs: crear y editar.',
  'Sesiones: crear una clase puntual o una serie semanal; editar horario, cupo o instructor.',
  'Reservas: reservar a un socio con crédito de su pack y anotarlo en lista de espera.',
] as const;

const COMMON_CANNOT_WRITE = [
  { action: 'Cobrar, caja, links o QR de Mercado Pago', href: '/dashboard/caja', label: 'Caja' },
  { action: 'Devoluciones', href: '/dashboard/devoluciones', label: 'Devoluciones' },
  { action: 'Configuración del negocio y Mercado Pago', href: '/dashboard/config', label: 'Configuración' },
  { action: 'Borrar o cancelar gastos, staff o roles', href: '/dashboard', label: 'Inicio' },
  { action: 'Subir archivos (comprobantes, fotos, documentos)', href: '/dashboard/gastos', label: 'Gastos' },
] as const;

const CLUB_CANNOT_WRITE = [
  { action: 'Débito automático (alta o baja)', href: '/dashboard/caja', label: 'Caja' },
  { action: 'Pase manual o abrir la puerta', href: '/dashboard/puerta', label: 'Puerta' },
  {
    action: 'Reservas pagadas en el momento (drop-in), borrar afiliados, servicios, packs, sesiones, series o reservas',
    href: '/dashboard',
    label: 'Inicio',
  },
] as const;

const SECURITY_REASON =
  'Por seguridad, eso no se hace desde el asistente: podría mover dinero, cambiar datos o borrar información. Hacelo desde el panel.';

function limitsForModules(modules: readonly string[]) {
  const hasClub = modules.includes('club');
  return {
    canWrite: [...COMMON_CAN_WRITE, ...(hasClub ? CLUB_CAN_WRITE : [])],
    cannotDo: [...COMMON_CANNOT_WRITE, ...(hasClub ? CLUB_CANNOT_WRITE : [])],
  };
}

/** Texto para el system prompt del chat. */
export function assistantWriteInstructions(modules: readonly string[] = []): string {
  const limits = limitsForModules(modules);
  return [
    'Escritura: nunca cambies nada directo. Usá las tools propose_* para armar una propuesta; el usuario la confirma con el botón de la tarjeta (vence en 2 minutos). Hasta que no veas confirm_proposal con status done, no digas que quedó hecho.',
    'Antes de proponer, buscá los ids con las tools de lectura disponibles. No inventes ids ni montos: si falta un dato, preguntalo.',
    `Podés proponer: ${limits.canWrite.join(' ')}`,
    `No podés (por seguridad): ${limits.cannotDo.map((item) => item.action).join('; ')}. Si te lo piden, llamá get_assistant_limits, decí que es por seguridad y pasá el link de la pantalla.`,
    ...(modules.includes('ecommerce')
      ? ['No hay tools MCP de E-commerce para consultar o modificar productos, clientes o ventas; no afirmes que lo hiciste ni inventes datos.']
      : []),
  ].join('\n');
}

/** Qué puede y qué no puede escribir el asistente, con el motivo y la pantalla. */
export function registerLimitsTools(
  server: McpServer,
  modules: readonly string[] = [],
): void {
  const limits = limitsForModules(modules);
  server.registerTool(
    'get_assistant_limits',
    {
      title: 'Qué puede hacer el asistente',
      description:
        'Llamala cuando el usuario pida cobrar, devolver, configurar, borrar o subir archivos; o cuando pregunte qué podés hacer. Devuelve los límites relevantes a los módulos activos y sus pantallas.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      jsonResult({
        canPropose: limits.canWrite,
        cannotDo: limits.cannotDo.map((item) => item.action),
        reason: SECURITY_REASON,
        howItWorks:
          'Todo cambio se propone en una tarjeta y recién se hace cuando el usuario toca Confirmar (vence en 2 minutos). Los permisos son los mismos que en el panel.',
        links: limits.cannotDo.map(({ href, label }) => ({ href, label })),
        ...(modules.includes('ecommerce')
          ? { unavailable: ['Tools MCP para consultar o modificar productos, clientes o ventas.'] }
          : {}),
      }),
  );
}
