/**
 * Catálogo global de permisos de producto (RN-ROL-003 / RN-ROL-009).
 *
 * @remarks Los códigos son fijos: la API autorizará por `code`, no por ruta HTTP.
 * Los roles por tenant eligen un subconjunto de esta lista.
 */
export type PermissionDefinition = {
  code: string;
  description: string;
  dangerous: boolean;
};

/** Slugs de roles sistema creados al alta de tenant (RN-ROL-002). */
export const SYSTEM_ROLE_SLUGS = {
  admin: 'admin',
  superAdmin: 'super-admin',
  entrenador: 'entrenador',
} as const;

export type SystemRoleSlug =
  (typeof SYSTEM_ROLE_SLUGS)[keyof typeof SYSTEM_ROLE_SLUGS];

/**
 * Roles que no se editan ni se eliminan (Admin de gym y Super Admin de plataforma).
 */
export function isProtectedRoleSlug(slug: string): boolean {
  return (
    slug === SYSTEM_ROLE_SLUGS.admin || slug === SYSTEM_ROLE_SLUGS.superAdmin
  );
}

/**
 * Permisos MVP. Ampliar aquí cuando aparezcan módulos nuevos.
 */
export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  {
    code: 'tenant.settings.read',
    description: 'Ver configuración del gym',
    dangerous: false,
  },
  {
    code: 'tenant.settings.write',
    description: 'Editar configuración del gym',
    dangerous: false,
  },
  {
    code: 'members.read',
    description: 'Ver afiliados y clientes',
    dangerous: false,
  },
  {
    code: 'members.write',
    description: 'Alta y edición de ficha de afiliados y clientes',
    dangerous: false,
  },
  {
    code: 'members.deactivate',
    description: 'Suspender o dar de baja afiliados',
    dangerous: true,
  },
  {
    code: 'members.import',
    description: 'Migrar afiliados masivamente desde otro sistema',
    dangerous: true,
  },
  {
    code: 'staff.read',
    description: 'Ver staff',
    dangerous: false,
  },
  {
    code: 'staff.write',
    description: 'Alta y edición de staff; asignación de roles',
    dangerous: false,
  },
  {
    code: 'roles.write',
    description: 'Crear y editar roles custom',
    dangerous: false,
  },
  {
    code: 'catalog.write',
    description: 'Servicios, packs y precios',
    dangerous: false,
  },
  {
    code: 'products.read',
    description: 'Ver productos y movimientos de stock',
    dangerous: false,
  },
  {
    code: 'products.write',
    description: 'Administrar productos y ajustar stock',
    dangerous: false,
  },
  {
    code: 'sessions.write',
    description: 'Sesiones, cupos y calendario',
    dangerous: false,
  },
  {
    code: 'reservations.write',
    description: 'Reservas operadas por staff',
    dangerous: false,
  },
  {
    code: 'cashier.operate',
    description: 'Operar caja del día',
    dangerous: false,
  },
  {
    code: 'expenses.read',
    description: 'Ver gastos del gym y sus comprobantes',
    dangerous: false,
  },
  {
    code: 'expenses.write',
    description: 'Cargar, editar y borrar gastos y sus etiquetas',
    dangerous: false,
  },
  {
    code: 'transaction_items.refund',
    description: 'Devoluciones y reembolsos',
    dangerous: true,
  },
  {
    code: 'access.manual_pass',
    description: 'Pase manual en puerta',
    dangerous: true,
  },
  {
    code: 'access.verify',
    description: 'Verificar ingreso QR y ver historial de intentos',
    dangerous: false,
  },
  {
    code: 'routines.write',
    description: 'Catálogo y asignación de rutinas',
    dangerous: false,
  },
  {
    code: 'reports.read',
    description: 'Ver reportes mínimos',
    dangerous: false,
  },
  {
    code: 'audit.read',
    description: 'Ver eventos de auditoría del gym',
    dangerous: false,
  },
  {
    code: 'mp.connect',
    description: 'Conectar o cambiar cuenta Mercado Pago',
    dangerous: true,
  },
  {
    code: 'tenant.plan.debit.cancel',
    description: 'Cancelar el débito automático del plan Faciliter',
    dangerous: true,
  },
  {
    code: 'tenant.plan.finalize',
    description: 'Finalizar el plan Faciliter al vencimiento',
    dangerous: true,
  },
  {
    code: 'platform.tenants.read',
    description: 'Listar gyms de la plataforma',
    dangerous: false,
  },
  {
    code: 'platform.tenants.write',
    description: 'CRUD gyms de la plataforma',
    dangerous: true,
  },
  {
    code: 'platform.impersonate',
    description: 'Impersonar staff de cualquier gym',
    dangerous: true,
  },
] as const;

/** Códigos asignados al rol seed Entrenador (Admin recibe todo el catálogo). */
export const ENTRENADOR_PERMISSION_CODES: readonly string[] = [
  'members.read',
  'sessions.write',
  'routines.write',
  'reports.read',
  'access.verify',
];
