const TOOL_DONE: Record<string, string> = {
  search_members: 'Buscó afiliados',
  get_member_account: 'Consultó el estado de cuenta',
  preview_member_access: 'Consultó si puede entrar',
  list_sessions: 'Listó sesiones',
  get_session: 'Consultó una sesión',
  get_cash_day: 'Consultó la caja',
  suggest_nav: 'Sugirió una pantalla',
  get_reports_summary: 'Consultó reportes generales',
  get_reports_series: 'Consultó la comparativa de reportes',
  get_member_reports_summary: 'Consultó reportes de un afiliado',
  get_expenses_summary: 'Consultó gastos',
  list_expenses: 'Listó gastos',
  list_refund_requests: 'Listó devoluciones',
  list_debit_mandates: 'Listó débitos',
  list_services: 'Listó servicios',
  list_packs: 'Listó packs',
  get_pack: 'Consultó un pack',
  list_roles: 'Listó roles',
  get_role: 'Consultó un rol',
  search_audit_events: 'Buscó en auditoría',
  get_help: 'Consultó la ayuda',
  search_staff: 'Buscó staff',
  get_assistant_limits: 'Revisó qué puede hacer',
};

const TOOL_PENDING: Record<string, string> = {
  search_members: 'Buscando afiliados…',
  get_member_account: 'Consultando estado de cuenta…',
  preview_member_access: 'Consultando ingreso…',
  list_sessions: 'Listando sesiones…',
  get_session: 'Consultando sesión…',
  get_cash_day: 'Consultando caja…',
  suggest_nav: 'Buscando una pantalla…',
  get_reports_summary: 'Consultando reportes generales…',
  get_reports_series: 'Consultando la comparativa de reportes…',
  get_member_reports_summary: 'Consultando reporte del afiliado…',
  get_expenses_summary: 'Consultando gastos…',
  list_expenses: 'Listando gastos…',
  list_refund_requests: 'Listando devoluciones…',
  list_debit_mandates: 'Listando débitos…',
  list_services: 'Listando servicios…',
  list_packs: 'Listando packs…',
  get_pack: 'Consultando pack…',
  list_roles: 'Listando roles…',
  get_role: 'Consultando rol…',
  search_audit_events: 'Buscando en auditoría…',
  get_help: 'Consultando la ayuda…',
  search_staff: 'Buscando staff…',
  get_assistant_limits: 'Revisando qué puede hacer…',
};

/** Una línea legible para cada tool en el hilo, sin mostrar sus argumentos. */
export function toolLineLabel(toolName: string, pending: boolean): string {
  const key = toolName.trim().split(/(?:__|[.:])/).at(-1) ?? toolName.trim();
  const proposal = key.startsWith('propose_');
  if (pending) {
    return TOOL_PENDING[key] ?? (proposal ? 'Armando la propuesta…' : `Usando ${key}…`);
  }
  return TOOL_DONE[key] ?? (proposal ? 'No se pudo armar la propuesta' : `Usó ${key}`);
}
