import { ActivityHit } from './activity.types';

/**
 * Rutas públicas con slug del gym (web pública `{slug}/` y avisos).
 *
 * @remarks `path` es la ruta montada, así que incluye el prefijo global `api`.
 * Una entrada acá cuenta peticiones de SSR (cada render del catálogo y cada
 * ícono), no visitantes: un mismo visitante puede sumar 2-3.
 */
const PUBLIC_SLUG_ROUTES = [
  /^\/api\/public\/tenants\/by-slug\/([^/]+)/,
  /^\/api\/ads\/serve\/([^/]+)/,
];

/**
 * Qué superficie y actor corresponde a esta petición.
 *
 * @remarks Lo que no entra acá no se cuenta: health, auth, plataforma y las
 * rutas de identity (sin tenant).
 */
export function classifyRequest(
  path: string,
  user?: { profileType: string; tenantId?: string },
): ActivityHit | null {
  if (user?.profileType === 'STAFF' && user.tenantId) {
    return { surface: 'DASHBOARD', actor: 'STAFF', tenantId: user.tenantId };
  }
  if (user?.profileType === 'MEMBER' && user.tenantId) {
    return { surface: 'PORTAL', actor: 'MEMBER', tenantId: user.tenantId };
  }
  if (user) return null;

  const route = PUBLIC_SLUG_ROUTES.map((re) => re.exec(path)).find(Boolean);
  if (!route) return null;
  return {
    surface: 'PUBLIC_WEB',
    actor: 'ANON',
    slug: decodeURIComponent(route[1]),
  };
}
