export const COMMON_TOPICS = [
  'mercadopago',
  'gastos',
  'caja',
  'devoluciones',
  'reportes',
  'roles',
  'avisos',
  'app',
  'cuenta',
  'plan',
  'chat',
  'soporte',
] as const;

export const CLUB_TOPICS = [
  'guia',
  'afiliados',
  'migracion',
  'packs',
  'sesiones',
  'puerta',
  'vencimientos',
  'debito',
  'carpeta',
] as const;

export const ECOMMERCE_TOPICS = ['ecommerce'] as const;

export const PUBLIC_TOPICS = [
  'producto',
  ...COMMON_TOPICS,
  ...CLUB_TOPICS,
  ...ECOMMERCE_TOPICS,
] as const;

export type HelpTopic = (typeof PUBLIC_TOPICS)[number];

export function helpTopicsForModules(modules?: readonly string[]): HelpTopic[] {
  if (!modules) return [...PUBLIC_TOPICS];
  return [
    ...COMMON_TOPICS,
    ...(modules.includes('club') ? CLUB_TOPICS : []),
    ...(modules.includes('ecommerce') ? ECOMMERCE_TOPICS : []),
  ];
}
