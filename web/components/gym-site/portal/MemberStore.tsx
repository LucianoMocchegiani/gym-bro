'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PackPlanCard } from '@/components/marketing/PackPlanCard';
import { ProductCatalogItems } from '@/components/gym-site/PublicProductCatalog';
import { ApiClientError } from '@/lib/api/client';
import type { ListResult } from '@/lib/api/list';
import {
  getMyGymMpConnected,
  listMyStorePacks,
} from '@/lib/api/member-portal';
import {
  listPublicStoreProductCategories,
  listPublicStoreProducts,
} from '@/lib/api/member-store';
import {
  storePackItems,
  type PublicProduct,
  type PublicProductCategory,
  type StorePack,
} from '@/lib/api/public-tenant-catalog';
import { packCartLine, useMemberCart } from '@/lib/member-cart';
import { useMemberArea } from './MemberArea';

/** Tienda del socio: planes y productos para sumar al carrito. */
export function MemberStore() {
  const { cartOwner, slug, hasPlans, hasProducts } = useMemberArea();
  const cart = useMemberCart(cartOwner);
  const [packs, setPacks] = useState<StorePack[] | null>(null);
  const [products, setProducts] = useState<ListResult<PublicProduct> | null>(null);
  const [productCategories, setProductCategories] = useState<PublicProductCategory[]>([]);
  const [productPage, setProductPage] = useState(1);
  const [productQuery, setProductQuery] = useState('');
  const [productCategoryCode, setProductCategoryCode] = useState('');
  const [mpConnected, setMpConnected] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (hasProducts) {
      void listPublicStoreProductCategories(slug).then((categories) => {
        if (!cancelled) setProductCategories(categories);
      }).catch(() => {
        if (!cancelled) setProductCategories([]);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [hasProducts, slug]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [connected, storePacks, storeProducts] = await Promise.all([
          getMyGymMpConnected(),
          hasPlans ? listMyStorePacks() : Promise.resolve([]),
          hasProducts
            ? listPublicStoreProducts(slug, productPage, {
                q: productQuery,
                categoryCode: productCategoryCode,
              })
            : Promise.resolve(null),
        ]);
        if (!cancelled) {
          setPacks(storePacks);
          setProducts(storeProducts);
          setMpConnected(connected);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : 'No se pudo cargar la tienda',
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hasPlans, hasProducts, productPage, productQuery, productCategoryCode, slug]);

  function packAction(pack: StorePack) {
    if (mpConnected !== true || pack.price < 1) {
      return <p className="muted small">Se contrata en el gym.</p>;
    }
    if (cart.has('PACK', pack.id)) {
      return (
        <Link className="mkt-btn-ghost" href="/portal/carrito">
          En el carrito
        </Link>
      );
    }
    return (
      <button
        type="button"
        className="mkt-btn-primary"
        onClick={() => cart.add(packCartLine(pack))}
      >
        Agregar al carrito
      </button>
    );
  }

  return (
    <section className="mkt-inner mkt-section">
      <p className="eyebrow">Tienda</p>
      <h2 className="mkt-h2">
        {hasPlans ? (hasProducts ? 'Planes y productos' : 'Planes') : 'Productos'}
      </h2>
      {error ? <p className="error">{error}</p> : null}
      {mpConnected === false ? (
        <p className="muted">
          El pago online no está disponible. Consultá en el gym.
        </p>
      ) : null}
      {hasPlans ? (
        <>
          <h3>Planes</h3>
          {!packs ? (
            error ? null : <p className="muted">Cargando planes…</p>
          ) : packs.length === 0 ? (
            <p className="muted">Todavía no hay planes publicados.</p>
          ) : (
            <div className="mkt-plans">
              {packs.map((pack) => (
                <PackPlanCard
                  key={pack.id}
                  name={pack.name}
                  price={pack.price}
                  billingPeriod={pack.billingPeriod}
                  description={pack.description}
                  items={storePackItems(pack)}
                  action={packAction(pack)}
                />
              ))}
            </div>
          )}
        </>
      ) : null}
      {hasProducts ? (
        <>
          <h3>Productos</h3>
          {!products ? (
            error ? null : <p className="muted">Cargando productos…</p>
          ) : (
            <ProductCatalogItems
              result={products}
              categories={productCategories}
              query={productQuery}
              categoryCode={productCategoryCode}
              cartOwner={cartOwner}
              canPurchase={(product) => mpConnected === true && product.price >= 1}
              unavailableMessage="El pago online no está disponible."
              checkoutHref="/portal/carrito"
              onPageChange={setProductPage}
              onFilterChange={(query, categoryCode) => {
                setProductPage(1);
                setProductQuery(query);
                setProductCategoryCode(categoryCode);
              }}
              showCartLink={false}
            />
          )}
        </>
      ) : null}
      {cart.count > 0 ? (
        <p className="small">
          <Link href="/portal/carrito">Ir al carrito ({cart.count})</Link>
        </p>
      ) : null}
    </section>
  );
}
