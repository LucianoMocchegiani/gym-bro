/**
 * Tienda pública del gym (`{slug}/`, sin auth).
 */

import { fetchPublicApi } from '@/lib/api/public-fetch';
import type { TenantSiteContent } from '@/lib/api/tenant-site';
import type { ListResult } from '@/lib/api/list';

export type StorePackComponent = {
  serviceId: string;
  serviceName: string;
  serviceType: 'ACCESO_LIBRE' | 'POR_SESIONES';
  creditAmount: number | null;
};

/** Pack vendible del gym (mismo shape que `GET /me/packs`). */
export type StorePack = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  billingPeriod: 'MONTHLY' | 'ONE_TIME';
  creditsExpireAt: string | null;
  kind: 'ACCESS' | 'CREDITS' | 'MIXED';
  components: StorePackComponent[];
};

export type PublicProductCategory = { code: string; name: string };

export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
};

export type PublicTenantCatalog = {
  tenant: { name: string; slug: string };
  /** true = MP conectado: se compra online. */
  onlineCheckout: boolean;
  packs: StorePack[];
  hasPlans: boolean;
  hasProducts: boolean;
  /** Hero y sliders editables (RN-CTA-010); null = vidriera por defecto. */
  site: TenantSiteContent | null;
};

/**
 * @returns `null` si el gym no existe, está suspendido o la API no responde.
 */
export function fetchPublicTenantCatalog(
  slug: string,
): Promise<PublicTenantCatalog | null> {
  return fetchPublicApi<PublicTenantCatalog>(
    `/public/tenants/by-slug/${encodeURIComponent(slug)}/packs`,
    0,
  );
}

export function fetchPublicProductCategories(
  slug: string,
): Promise<PublicProductCategory[] | null> {
  return fetchPublicApi<PublicProductCategory[]>(
    `/public/tenants/by-slug/${encodeURIComponent(slug)}/products/categories`,
    0,
  );
}

export function fetchPublicProducts(
  slug: string,
  page: number,
  filters: { q?: string; categoryCode?: string } = {},
): Promise<ListResult<PublicProduct> | null> {
  const query = new URLSearchParams({ page: String(page) });
  if (filters.q) query.set('q', filters.q);
  if (filters.categoryCode) query.set('categoryCode', filters.categoryCode);
  return fetchPublicApi<ListResult<PublicProduct>>(
    `/public/tenants/by-slug/${encodeURIComponent(slug)}/products?${query}`,
    0,
  );
}

/** Línea legible de un componente: «Acceso libre a X» / «8 clases de Y». */
export function storeComponentLabel(c: StorePackComponent): string {
  if (c.serviceType === 'ACCESO_LIBRE') {
    return `Acceso libre a ${c.serviceName}`;
  }
  const n = c.creditAmount ?? 0;
  return `${n} ${n === 1 ? 'clase' : 'clases'} de ${c.serviceName}`;
}

/** Ítems de la tarjeta del plan: componentes y vencimiento de créditos. */
export function storePackItems(pack: StorePack): string[] {
  const items = pack.components.map(storeComponentLabel);
  if (pack.creditsExpireAt) {
    items.push(
      `Créditos vencen el ${new Date(pack.creditsExpireAt).toLocaleDateString('es-AR')}`,
    );
  }
  return items;
}
