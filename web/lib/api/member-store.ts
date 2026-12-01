import { apiRequest } from '@/lib/api/client';
import type { ListResult } from '@/lib/api/list';
import type {
  PublicProduct,
  PublicProductCategory,
} from '@/lib/api/public-tenant-catalog';

function productsUrl(slug: string, query: URLSearchParams) {
  return `/public/tenants/by-slug/${encodeURIComponent(slug)}/products?${query}`;
}

export function listPublicStoreProductCategories(
  slug: string,
): Promise<PublicProductCategory[]> {
  return apiRequest(
    `/public/tenants/by-slug/${encodeURIComponent(slug)}/products/categories`,
    { auth: false },
  );
}

export function listPublicStoreProducts(
  slug: string,
  page: number,
  filters: { q?: string; categoryCode?: string } = {},
): Promise<ListResult<PublicProduct>> {
  const query = new URLSearchParams({ page: String(page), pageSize: '12' });
  if (filters.q) query.set('q', filters.q);
  if (filters.categoryCode) query.set('categoryCode', filters.categoryCode);
  return apiRequest(productsUrl(slug, query), { auth: false });
}
