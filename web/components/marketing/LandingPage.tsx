import type { ReactNode } from 'react';
import {
  NavIconAssistant,
  NavIconCash,
  NavIconDoor,
  NavIconFaciliterMark,
  NavIconPack,
  NavIconPeople,
} from '@/components/AdminNavIcons';
import { AskAssistantButton } from '@/components/marketing/AskAssistantButton';
import { Carousel, type CarouselItem } from '@/components/marketing/Carousel';
import { MarketingShell } from '@/components/marketing/MarketingShell';
import { MktShell } from '@/components/marketing/MktShell';
import { PackPlanCard } from '@/components/marketing/PackPlanCard';
import { fetchPublicPlatformPacks } from '@/lib/api/public-platform';
import { BOOKING_URL, publicSiteUrl } from '@/lib/site-url';

type ProductSlide = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  /** Opciones cortas (ej. las dos formas de la puerta). */
  tags?: string[];
  /** Completa «Quiero más información de …» para el asistente. */
  topic: string;
  icon: ReactNode;
};

const SLIDES: ProductSlide[] = [
  {
    id: 'plataforma',
    eyebrow: 'Faciliter Gym · Plataforma',
    title: 'Una plataforma para administrar gimnasios y clubes.',
    body: 'Desde los socios y los cobros hasta las clases y los accesos.',
    topic: 'Faciliter Gym',
    icon: <NavIconFaciliterMark />,
  },
  {
    id: 'servicios',
    eyebrow: 'Faciliter Gym · Servicios',
    title: 'Planes y servicios para tu gimnasio.',
    body: 'Configurá cuotas, clases sueltas y packs de créditos según la propuesta de tu club.',
    topic: 'los servicios y packs',
    icon: <NavIconPack />,
  },
  {
    id: 'cobros',
    eyebrow: 'Faciliter Gym · Caja y cobros',
    title: 'Cobros y caja, más simples.',
    body: 'Registrá pagos online y presenciales, débito automático y efectivo desde un mismo lugar.',
    topic: 'los cobros',
    icon: <NavIconCash />,
  },
  {
    id: 'socio',
    eyebrow: 'Faciliter Gym · Portal del socio',
    title: 'Tu club, también en el celular.',
    body: 'Tus socios pueden reservar clases, comprar packs y consultar pagos, documentos y avisos desde la app o la web.',
    topic: 'la app y el portal del socio',
    icon: <NavIconPeople />,
  },
  {
    id: 'puerta',
    eyebrow: 'Faciliter Gym · Accesos',
    title: 'Controlá los accesos del club.',
    body: 'Validá el ingreso de socios y consultá el historial. Elegí el método de acceso:',
    tags: ['Kuatia: credencial en la app (QR)', 'ZKTeco: huella, tarjeta o PIN'],
    topic: 'la puerta de acceso',
    icon: <NavIconDoor />,
  },
  {
    id: 'asistente',
    eyebrow: 'Faciliter Gym · Asistente',
    title: 'Consultá la información de tu operación.',
    body: 'Consultá datos de socios, caja o clases con preguntas simples. El asistente informa, pero no cobra ni modifica datos.',
    topic: 'el asistente',
    icon: <NavIconAssistant />,
  },
];

const SLIDE_ITEMS: CarouselItem[] = SLIDES.map((slide) => ({
  id: slide.id,
  label: slide.title,
  content: (
    <div className="mkt-slide">
      <span className="mkt-icon-box" aria-hidden="true">
        {slide.icon}
      </span>
      <p className="eyebrow">{slide.eyebrow}</p>
      <h3 className="mkt-slide-title">{slide.title}</h3>
      <p className="mkt-slide-body">{slide.body}</p>
      {slide.tags ? (
        <ul className="mkt-slide-tags">
          {slide.tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
        </ul>
      ) : null}
      <AskAssistantButton
        message={`Quiero más información de ${slide.topic}`}
      >
        Más información
      </AskAssistantButton>
    </div>
  ),
}));

/**
 * Landing Faciliter: hero, slider de producto (el detalle lo da el asistente
 * con «Más información»), planes del catálogo y CTA.
 */
export async function LandingPage() {
  const site = publicSiteUrl();
  const packs = await fetchPublicPlatformPacks();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${site}#organization`,
        name: 'Faciliter',
        url: site,
        logo: `${site}/faciliter-logo.png`,
        areaServed: { '@type': 'Country', name: 'Argentina' },
      },
      {
        '@type': 'SoftwareApplication',
        name: 'Faciliter Gym',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Android, iOS',
        description:
          'Faciliter Gym ayuda a gimnasios y clubes a gestionar socios, servicios, cobros, clases, accesos y el portal del socio.',
        url: site,
        image: `${site}/faciliter-logo.png`,
        publisher: { '@id': `${site}#organization` },
        offers: {
          '@type': 'Offer',
          availability: 'https://schema.org/InStock',
          url: `${site}#precio`,
        },
        areaServed: { '@type': 'Country', name: 'Argentina' },
      },
    ],
  };

  return (
    <MarketingShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <MktShell as="section" className="mkt-hero">
        <div className="mkt-hero-copy">
          <h1>
            Tu software, <span className="accent-text">a tu manera.</span>
          </h1>
          <p className="mkt-lead">
            Diseñamos soluciones a medida para cada negocio y creamos productos
            propios, como Faciliter Gym para gimnasios y clubes.
          </p>
          <div className="mkt-hero-actions">
            <a
              className="mkt-btn-primary"
              href={BOOKING_URL}
              target="_blank"
              rel="noreferrer"
            >
              Hablemos de tu proyecto
            </a>
            <a className="mkt-btn-ghost" href="#producto">
              Conocé Faciliter Gym
            </a>
          </div>
        </div>
      </MktShell>

      <section id="producto" className="mkt-inner mkt-section-tight">
        <h2 className="mkt-h2">Faciliter Gym</h2>
        <Carousel
          className="site-slider faciliter-main-slider"
          items={SLIDE_ITEMS}
          label="Funciones de Faciliter Gym"
        />
      </section>

      <section id="precio" className="mkt-inner mkt-section">
        <h2 className="mkt-h2">Planes</h2>
        <p className="mkt-section-lead">
          Elegí un plan para dar de alta tu organización.
        </p>
        {packs.length === 0 ? (
          <p className="muted">El catálogo no está disponible ahora.</p>
        ) : (
          <div className="mkt-plans">
            {packs.map((pack) => (
              <PackPlanCard
                key={pack.id}
                name={pack.name}
                price={pack.price}
                billingPeriod={pack.billingPeriod}
                description={pack.description}
                items={pack.services.map((s) => s.name)}
                action={
                  <a
                    className="mkt-btn-primary"
                    href={`/empezar?pack=${encodeURIComponent(pack.id)}`}
                  >
                    Contratar
                  </a>
                }
              />
            ))}
          </div>
        )}
      </section>

      <section className="mkt-inner mkt-section-tight">
        <div className="mkt-cta-panel">
          <div>
            <h2 className="mkt-h2">Diseñemos una solución a medida</h2>
            <p className="muted">
              Contanos qué necesitás y pensemos juntos una solución a tu medida.
            </p>
          </div>
          <div className="mkt-hero-actions">
            <a
              className="mkt-btn-primary"
              href={BOOKING_URL}
              target="_blank"
              rel="noreferrer"
            >
              Agendá una reunión
            </a>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
