export const PRODUCT_CATEGORIES = [
  { code: 'electronics', name: 'Electrónica' },
  { code: 'home-garden', name: 'Hogar y Jardín' },
  { code: 'clothing-accessories', name: 'Ropa y Accesorios' },
  { code: 'sports-fitness', name: 'Deportes y Fitness' },
  { code: 'beauty-personal-care', name: 'Belleza y Cuidado Personal' },
  { code: 'vehicles-accessories', name: 'Vehículos y Accesorios' },
  { code: 'baby-toys', name: 'Bebés y Juguetes' },
  { code: 'tools-construction', name: 'Herramientas y Construcción' },
  { code: 'food-beverages', name: 'Alimentos y Bebidas' },
  { code: 'pets', name: 'Mascotas' },
  { code: 'other', name: 'Otros' },
] as const;

export const PRODUCT_CATEGORY_CODES = PRODUCT_CATEGORIES.map(
  ({ code }) => code,
);
