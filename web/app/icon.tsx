import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { headers } from 'next/headers';
import { ImageResponse } from 'next/og';
import { fetchPublicTenantCatalog } from '@/lib/api/public-tenant-catalog';
import { extractTenantSlugFromHost } from '@/lib/tenant-host';

export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

export default async function Icon() {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host') ?? '';
  const slug = extractTenantSlugFromHost(host);
  const catalog = slug ? await fetchPublicTenantCatalog(slug) : null;
  const icon = catalog?.site?.brandIcon;
  const src =
    icon ??
    `data:image/png;base64,${(
      await readFile(join(process.cwd(), 'public', 'faciliter-logo.png'))
    ).toString('base64')}`;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#0a0a0a',
        padding: icon ? 0 : 4,
      }}
    >
      <img
        src={src}
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </div>,
    size,
  );
}
