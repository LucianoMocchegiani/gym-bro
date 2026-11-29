import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SITE_DEFAULT_PRIMARY_COLOR } from '@/lib/api/tenant-site';
import { resolveGymSite } from '@/lib/gym-site';
import { siteBrandStyle } from '@/lib/site-theme';
import { GymCheckoutClient } from './GymCheckoutClient';

export const metadata: Metadata = {
  title: 'Comprar',
  robots: { index: false, follow: false },
};

/**
 * Compra online de un pack (`?pack=`) o carrito de productos (`?cart=1`).
 */
export default async function ComprarPage({
  searchParams,
}: {
  searchParams: Promise<{ pack?: string; cart?: string }>;
}) {
  const site = await resolveGymSite();
  if (!site) {
    notFound();
  }
  const { slug, catalog } = site;
  const brandColor = catalog.site?.themeColor ?? SITE_DEFAULT_PRIMARY_COLOR;
  const { pack: packId, cart } = await searchParams;
  const pack = catalog.packs.find((p) => p.id === packId);

  if ((!pack && cart !== '1') || !catalog.onlineCheckout) {
    return (
      <div className="login-page gym-site-branded" style={siteBrandStyle(brandColor)}>
        <div className="login-theme-slot">
          <ThemeToggle />
        </div>
        <div className="login-card">
          <p className="brand">{catalog.tenant.name}</p>
          <h1>No disponible</h1>
          <p className="muted">
            {!catalog.onlineCheckout
              ? 'Este gym todavía no vende online. Consultá en el mostrador.'
              : 'Ese plan no está a la venta.'}
          </p>
          <Link className="btn" href="/#planes">
            Ver planes
          </Link>
        </div>
      </div>
    );
  }

  return (
    <GymCheckoutClient
      slug={slug}
      gymName={catalog.tenant.name}
      brandColor={brandColor}
      pack={pack}
      cartCheckout={cart === '1'}
    />
  );
}
