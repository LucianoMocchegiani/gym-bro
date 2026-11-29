'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ListPagination } from '@/components/AdminList';
import type { ListResult } from '@/lib/api/list';
import type { PublicProduct } from '@/lib/api/public-tenant-catalog';
import { useMemberSession } from '@/lib/auth/useMemberSession';
import { useMemberCart, productCartLine } from '@/lib/member-cart';
import styles from './PublicProductCatalog.module.css';

const price = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});

export function ProductCatalogItems({
  result,
  cartOwner,
  canPurchase,
  checkoutHref,
  onPageChange,
  unavailableMessage,
  showCartLink = true,
}: {
  result: ListResult<PublicProduct>;
  cartOwner: string;
  canPurchase: (product: PublicProduct) => boolean;
  checkoutHref: string;
  onPageChange: (page: number) => void;
  unavailableMessage?: string;
  showCartLink?: boolean;
}) {
  const cart = useMemberCart(cartOwner);
  const [added, setAdded] = useState<string | null>(null);

  return (
    <>
      <p className={styles.count}>{result.total} productos</p>
      <div className={styles.grid}>
        {result.items.map((product) => (
          <article key={product.id} className={styles.card}>
            {product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className={styles.image}
                src={product.imageUrl}
                alt={product.name}
                loading="lazy"
              />
            ) : (
              <div className={styles.placeholder} aria-hidden="true">
                Sin imagen
              </div>
            )}
            <div className={styles.detail}>
              <h3>{product.name}</h3>
              {product.description ? <p>{product.description}</p> : null}
              <strong>{price.format(product.price)}</strong>
              {canPurchase(product) ? (
                <>
                  <button
                    type="button"
                    className="mkt-btn-primary"
                    onClick={() => {
                      cart.add(productCartLine(product));
                      setAdded(product.id);
                    }}
                  >
                    {cart.has('PRODUCT', product.id) ? 'Agregar otra unidad' : 'Agregar al carrito'}
                  </button>
                  <Link
                    className="mkt-btn-ghost"
                    href={checkoutHref}
                    onClick={() => {
                      if (!cart.has('PRODUCT', product.id)) {
                        cart.add(productCartLine(product));
                      }
                    }}
                  >
                    {cart.has('PRODUCT', product.id) ? 'Comprar ahora' : 'Comprar'}
                  </Link>
                </>
              ) : unavailableMessage ? (
                <p className="muted small">{unavailableMessage}</p>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      {showCartLink && cart.count ? (
        <p className={styles.cartLink}>
          {added ? 'Producto agregado. ' : ''}
          <Link className="mkt-btn-primary" href={checkoutHref}>
            Ver carrito ({cart.count})
          </Link>
        </p>
      ) : null}
      <ListPagination
        page={result.page}
        hasMore={result.hasMore}
        onPageChange={onPageChange}
      />
    </>
  );
}

export function PublicProductCatalog({
  result,
  slug,
  onlineCheckout,
}: {
  result: ListResult<PublicProduct> | null;
  slug: string;
  onlineCheckout: boolean;
}) {
  const router = useRouter();
  const { session } = useMemberSession(slug);
  const cartOwner = session ? `${session.tenantId}:${session.memberId}` : `public:${slug}`;

  return (
    <section id="productos" className={styles.section}>
      <h2>Productos</h2>
      {result === null ? (
        <p role="status">No se pudo cargar el catálogo de productos.</p>
      ) : result.items.length === 0 ? (
        <p className={styles.muted}>Todavía no hay productos publicados.</p>
      ) : (
        <ProductCatalogItems
          result={result}
          cartOwner={cartOwner}
          canPurchase={(product) => onlineCheckout && product.price >= 1}
          checkoutHref="/comprar?cart=1"
          onPageChange={(page) => router.push(`/?page=${page}#productos`)}
          unavailableMessage="La compra online no está disponible para este producto."
        />
      )}
    </section>
  );
}
