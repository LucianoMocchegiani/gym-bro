/** Superficie que originó la petición (se cuentan por separado). */
export type ActivitySurface = 'DASHBOARD' | 'PORTAL' | 'PUBLIC_WEB';

/** Tipo de actor de la petición. */
export type ActivityActor = 'STAFF' | 'MEMBER' | 'ANON';

/** Clasificación de una petición, antes de resolver el tenant por slug. */
export type ActivityHit = {
  surface: ActivitySurface;
  actor: ActivityActor;
  tenantId?: string;
  slug?: string;
};

/** Fila agregada devuelta por `GET /api/tenants/platform/activity`. */
export type ActivityRow = {
  tenantId: string;
  tenantName: string;
  day: string;
  surface: ActivitySurface;
  actor: ActivityActor;
  requests: number;
};
