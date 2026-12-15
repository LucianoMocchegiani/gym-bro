# Catálogo de Faciliter e integración con Mercado Libre

- **Fecha:** 2026-11-29
- **Fuente:** definición con el usuario y auditoría del repositorio
- **Estado:** Etapa 1 en progreso local; sin migración aplicada a la base de la aplicación
- **Tema:** catálogo · productos · atributos · inventario · marketplaces · Mercado Libre
**Relacionado:** [propuesta previa de productos, stock y Mercado Libre](./2026-11-25-productos-stock-mercado-libre.md)

## Objetivo

Diseñar e implementar por etapas un catálogo propio, sencillo y multi-rubro para Faciliter, y permitir que cada tenant conecte opcionalmente su cuenta de Mercado Libre para publicar productos y recibir órdenes. Faciliter conserva la fuente de verdad de los datos generales y del inventario; cada marketplace administra su clasificación, atributos y particularidades sin acoplar el modelo interno a su taxonomía.

Este documento consolida la auditoría y las decisiones acordadas. La aprobación del alcance no autoriza desplegar, aplicar migraciones en producción ni publicar sin validar el flujo vigente con una cuenta de prueba de Argentina.

## Auditoría del estado actual

### Productos

La tabla `products` se crea en `api/prisma/migrations/20261126120000_products_inventory/migration.sql` y se accede desde `api/src/products/products.service.ts` mediante SQL parametrizado; no hay un modelo `Product` equivalente en `schema.prisma`.

Campos existentes: `id`, `tenant_id`, `name`, `description`, `price`, `image_url`, `stock_quantity`, `active`, `created_at` y `updated_at`. La descripción ya existe y no debe duplicarse. El precio actual es entero y no hay soporte explícito de moneda o decimales en el producto.

No se encontraron categorías, SKU, marca, modelo, GTIN/código de barras, peso, dimensiones ni variantes en el modelo o formulario de producto revisado (`web/components/products/ProductForm.tsx`). Tampoco se encontró una integración de Mercado Libre.

### Mercado Pago e inventario

Existe OAuth de Mercado Pago para pagos, con credenciales cifradas y renovación de tokens. Es una integración y autorización distinta de Mercado Libre; se puede tomar como referencia técnica, pero no compartir conexión ni tokens.

El inventario usa `product_stock_movements` y operaciones en `api/src/products/product-sales.ts`; las ventas internas hacen actualizaciones transaccionales con bloqueo de fila. La integración externa no debe modificar directamente `products.stock_quantity`. El flujo actual está ligado a ventas internas y todavía debe definirse una operación común que admita ventas de marketplace con idempotencia.

No se identificó una cola durable en la inspección realizada. Se debe decidir cómo persistir y reintentar eventos/órdenes sin depender de que un webhook llegue una sola vez o en orden.

## Definiciones acordadas

| Tema | Definición |
|---|---|
| Catálogo | Faciliter tendrá categorías principales propias, globales y con identificadores/códigos estables. No replicará el árbol de Mercado Libre. |
| Taxonomía externa | Categoría Faciliter solo aporta contexto. La categoría de Mercado Libre se determina por producto/publicación, usando el predictor y confirmación/selección del usuario; no hay mapeo uno a uno. |
| Fuente de verdad | Faciliter conserva los datos generales del producto y el inventario central. Mercado Libre es un canal opcional por tenant. |
| Descripción | Se reutiliza el campo actual; no se agrega otro equivalente. |
| Atributos externos | Se mantienen separados de los atributos generales de Faciliter y asociados a la publicación/categoría externa correspondiente. |
| OAuth | Conexión independiente por tenant y separada de Mercado Pago. Tokens protegidos con el mecanismo seguro existente, tras verificar su configuración para producción. |
| Envíos | Se contempla vender con envíos desde la primera versión; peso y dimensiones forman parte de los datos generales necesarios. |
| Variantes | No se implementan por ahora. Stock separado por talle/color requeriría un modelo explícito y cambios en ventas/inventario. |
| Precio | El precio base permanece en Faciliter. El precio de la publicación puede diferir sin modificar el producto original. Un cambio del precio base que afecte Mercado Libre requiere confirmación antes de actualizar la publicación. |
| Órdenes | Se incluyen en la primera versión: una compra en Mercado Libre debe registrarse como venta externa, actualizar el inventario central una sola vez y permitir tratar cancelaciones/devoluciones según política definida. |
| Producto existente de prueba | Hay un solo producto de prueba; se puede clasificar manualmente. No se necesita una regla general que asigne “Otros” a todos los productos ya existentes. |
| Despliegue | No ejecutar migraciones de producción ni desplegar sin validación integral con una cuenta de prueba de Argentina. |

## Categorías iniciales de Faciliter

Propuesta de categorías principales inspiradas en rubros comerciales de Argentina, no en la estructura completa de Mercado Libre:

| Código estable sugerido | Nombre |
|---|---|
| `electronics` | Electrónica |
| `home-garden` | Hogar y Jardín |
| `clothing-accessories` | Ropa y Accesorios |
| `sports-fitness` | Deportes y Fitness |
| `beauty-personal-care` | Belleza y Cuidado Personal |
| `vehicles-accessories` | Vehículos y Accesorios |
| `baby-toys` | Bebés y Juguetes |
| `tools-construction` | Herramientas y Construcción |
| `food-beverages` | Alimentos y Bebidas |
| `pets` | Mascotas |
| `other` | Otros |

Los códigos son propios de Faciliter. La categoría no determina una única categoría de Mercado Libre. El producto existente de prueba se clasificará manualmente; no se propone asignar categorías silenciosamente a productos antiguos.

## Modelo de catálogo propuesto

### Campos generales

Mantener los campos actuales y agregar solo lo reutilizable entre rubros/canales:

- `category_code`, código estable de categoría propia; obligatorio al crear productos nuevos y nullable para clasificar manualmente los existentes.
- `gtin`, opcional como texto para conservar ceros iniciales; validar longitudes 8, 12, 13 o 14 y dígitos. No se valida el dígito de control en esta etapa.
- `brand`, opcional; no agregar `model` porque suele formar parte del nombre del producto.
- No agregar SKU: se reutiliza el UUID existente como identificador del producto y se muestra en la administración.
- `weight_grams`, `length_mm`, `width_mm` y `height_mm`, opcionales. Las tres dimensiones se completan juntas; el peso puede cargarse independientemente.

Se eligieron gramos y milímetros para expresar peso y dimensiones enteros, sin conversión en la API. No convertir color/talle en columnas generales por defecto. Variantes quedan fuera del alcance actual.

### Atributos propios de Faciliter

Usar una solución relacional para definir y validar atributos, con un valor flexible por producto:

- Definiciones tenant-scoped con clave única dentro del tenant, nombre visible, tipo (`TEXT`, `NUMBER` o `BOOLEAN`), obligatoriedad y alcance global o categoría Faciliter.
- Valores asociados al producto y a la definición en una tabla separada, guardados como valores JSONB escalares tipados.
- Los administradores con permiso de escritura pueden crear definiciones; en esta etapa no se editan ni eliminan para evitar invalidar o borrar valores existentes.

Esto evita añadir columnas a `products` por cada rubro y permite validar los atributos propios. Color o talle pueden ser atributos descriptivos de un producto individual; si implican stocks distintos, requieren variantes explícitas. No se incluyen listas de opciones por ahora.

### Datos de Mercado Libre

Mantenerlos en el módulo/tablas del marketplace y por publicación, no en `products` ni mezclados con atributos propios:

- Categoría y dominio externos seleccionados para cada publicación.
- Atributos de Mercado Libre requeridos/opcionales y valores enviados, almacenados como JSONB junto a la publicación cuando resulte adecuado.
- Identificadores remotos de publicación y, si aplica al flujo vigente de la cuenta, User Product.

No crear una tabla de correspondencia categoría Faciliter ↔ categoría Mercado Libre: esa relación no es única. No crear tablas independientes para cada atributo externo si la API ya entrega requisitos variables por categoría.

## Modelo mínimo de integración recomendado

- **`MarketplaceConnection`:** tenant, proveedor, usuario externo, estado, expiración y credenciales cifradas. Mercado Libre separado de Mercado Pago.
- **`MarketplaceListing`:** vínculo tenant/producto/conexión, IDs remotos, categoría/dominio externos, estado de publicación, configuración/precio publicado, atributos externos y último resultado/error de sincronización.
- **Eventos/webhooks persistidos:** clave externa única, conexión/tenant, estado de procesamiento y datos mínimos necesarios para reintento y auditoría.
- **Órdenes e ítems de marketplace:** identificadores externos, estado, productos vinculados, cantidades y referencia al evento/origen; restricciones únicas para aplicar cada efecto de inventario una sola vez.

No agregar modelos de mapping de categoría ni jobs separados sin necesidad confirmada. La tabla/cola durable para procesar eventos depende de la infraestructura disponible; cron con tareas persistidas es una alternativa si no hay cola durable.

## Publicación: flujo previsto

1. Un tenant completa OAuth con su propia cuenta de Mercado Libre.
2. Selecciona un producto existente de Faciliter para publicar.
3. Faciliter consulta el predictor con el título y presenta las opciones. La categoría propia aporta contexto, no fuerza una categoría externa.
4. El usuario selecciona/confirma categoría; el backend consulta atributos, requisitos condicionales y ficha técnica vigentes.
5. El formulario presenta datos ya conocidos y permite completar los faltantes, incluidos los datos necesarios para envíos. Los valores externos se guardan en el borrador de la publicación.
6. El backend revalida requisitos y precio antes de enviar la publicación.
7. Se persiste el vínculo entre producto y publicación, IDs devueltos, categoría, atributos y estado/error.

El flujo exacto de publicación, User Products, imágenes y requisitos debe verificarse contra la API vigente y una cuenta de prueba argentina antes de implementarse.

## Precio, stock y órdenes

### Precio

El precio de Mercado Libre vive en la publicación, nunca reemplaza `products.price`. El diseño debe admitir el precio base, un porcentaje adicional y un precio personalizado por publicación, tal como exige el alcance original. Si un cambio del precio base afecta una publicación, se presenta para confirmación antes de enviarlo. La política exacta de cálculo/redondeo y la interfaz de confirmación quedan para el diseño técnico de etapa 3.

### Stock

El inventario central de Faciliter es la fuente de verdad. No actualizar `stock_quantity` directamente desde código de Mercado Libre. Reutilizar/ampliar una operación transaccional compartida con bloqueo/concurrencia segura y registro de movimiento, compatible con ventas internas y externas. La cantidad actualizada se sincroniza de vuelta a las publicaciones relacionadas.

### Órdenes

Una orden es una compra realizada por un cliente en Mercado Libre; no es el envío ni su etiqueta. El flujo debe persistir la notificación, consultar la orden actual a la API, registrar sus líneas y aplicar la venta en el inventario central de forma idempotente. Las notificaciones pueden repetirse, retrasarse o llegar desordenadas; no confiar solo en el payload del webhook para decidir un movimiento de stock.

Incluir estrategia de reintento y estados visibles para errores. Definir explícitamente cómo afectan cancelaciones, devoluciones y reembolsos al stock, evitando reponer dos veces. Registrar la venta como canal externo, sin asumir que el dinero ingresó en Caja física.

## Etapas de trabajo

### Etapa 1 — Fundación del catálogo

Cerrar e implementar el esquema: categorías, campos generales, atributos y tratamiento del producto existente. La migración local `api/prisma/migrations/20261202120000_faciliter_product_catalog/` agrega la lista global de categorías, campos de catálogo y tablas de definición/valores; no clasifica automáticamente los productos previos. La API expone categorías y definiciones por tenant, y la UI de productos permite clasificar productos, mantener los campos generales y crear/cargar atributos. La validación de atributos y dimensiones se mantiene en los límites del backend. La migración se ejecutó únicamente en un schema temporal local: preservó el producto previo sin categoría, creó las 11 categorías y rechazó dimensiones parciales. La etapa incluye también un buscador por nombre/descripción y filtro de categoría compartidos por el catálogo público y la tienda del portal; las opciones de categoría se limitan a las presentes en productos activos del tenant, y la búsqueda/filtro se aplican en el backend antes de paginar. La administración muestra el UUID existente del producto; no se agregan SKU ni modelo. No hacer todavía OAuth ni publicación; no aplicar esta migración en la base de la aplicación o producción antes de validar.

### Etapa 2 — Conexión con Mercado Libre

Implementar módulo independiente, OAuth multi-tenant, almacenamiento seguro/renovación de tokens y estado de conexión. Verificar separación de Mercado Pago y aislamiento entre tenants.

### Etapa 3 — Clasificación y publicación

Implementar predictor por producto, consulta de categorías/atributos, validación de requisitos, datos de envío, publicación y vinculación. Implementar precios base/porcentaje/personalizados y confirmación manual de cambios derivados del precio base.

### Etapa 4 — Órdenes e inventario

Procesar eventos y órdenes idempotentemente, registrar ventas externas, actualizar stock central transaccionalmente y sincronizar stock a Mercado Libre; resolver cancelaciones/devoluciones y reintentos.

### Etapa 5 — Validación y salida gradual

Probar conexión, publicación, precio, stock, órdenes, aislamiento, duplicados, errores/reintentos y devoluciones con una cuenta de prueba de Argentina. Documentar despliegue gradual. No desplegar a producción hasta pasar esta validación.

## Áreas del código afectadas

A confirmar durante el desglose técnico de cada etapa:

- DB/migraciones de `api/prisma` y acceso actual a productos en `api/src/products/`.
- Contratos API, autorización tenant y validaciones para productos, OAuth, publicaciones, eventos y órdenes.
- Formulario y administración de productos, incluido `web/components/products/ProductForm.tsx`.
- Servicio común de inventario/ventas, actualmente en `api/src/products/product-sales.ts` y ligado a ventas internas.
- Nuevo módulo independiente de marketplace; reutilizar patrones seguros de OAuth/cifrado existentes sin reutilizar credenciales de Mercado Pago.
- Pruebas unitarias/de integración, fixtures y configuración de credenciales/webhooks.

## Riesgos y decisiones por cerrar antes de cada etapa

1. La etapa 1 usa el UUID existente como identificador administrativo y no agrega SKU ni modelo; incluye GTIN opcional, marca opcional y medidas en gramos/milímetros. El precio existente sigue siendo entero en ARS. Revisar moneda y reglas de precio cuando se diseñe la publicación.
2. Categorías fijadas como lista global con códigos estables; el producto de prueba existente queda sin categoría hasta clasificarlo manualmente.
3. Atributos propios definidos por tenant con alcance global/categoría y tipos texto, número o booleano; sin opciones enumeradas y sin edición/borrado de definiciones en esta etapa.
4. Diseñar y verificar operaciones de inventario para ventas externas, idempotencia, concurrencia, cancelaciones y devoluciones; no crear ventas/caja falsas.
5. Determinar infraestructura durable de eventos/reintentos y límites/firmas de webhooks.
6. Validar User Products, publicación, precios, stock, envíos y requisitos actuales con cuenta de prueba de Argentina.
7. Especificar tratamiento de conexiones revocadas, expiración/renovación, secretos de producción y aislamiento por tenant.
8. Definir UX de confirmación de precio y manejo de publicaciones que rechaza Mercado Libre.

## Documentación oficial de referencia

La implementación debe volver a verificar endpoints, payloads y disponibilidad en una cuenta argentina de prueba; estos enlaces son punto de partida, no sustituyen la validación práctica:

- [Autenticación y autorización / OAuth](https://developers.mercadolibre.com.ar/es_ar/autenticacion-y-autorizacion)
- [Categorización de productos y predictor](https://developers.mercadolibre.com.ar/es_ar/categoriza-productos)
- [Atributos y fichas técnicas](https://developers.mercadolibre.com.ar/es_ar/atributos)
- [Publicar productos](https://developers.mercadolibre.com.ar/es_ar/publica-productos)
- [User Products](https://developers.mercadolibre.com.ar/es_ar/user-products)
- [API de precios](https://developers.mercadolibre.com.ar/es_ar/api-de-precios)
- [Notificaciones](https://developers.mercadolibre.com.ar/es_ar/productos-recibe-notificaciones)
- [Gestión de ventas](https://developers.mercadolibre.com.ar/es_ar/gestiona-ventas)

## No hacer

- No modificar `products` para guardar IDs de categoría o atributos de Mercado Libre.
- No replicar el árbol completo de categorías externas ni mapear una categoría propia a una única categoría externa.
- No duplicar `description`.
- No permitir que la integración escriba stock directamente o procese dos veces una orden.
- No compartir tokens/credenciales de Mercado Pago y Mercado Libre.
- No implementar variantes en esta etapa.
- No ejecutar migraciones de producción ni desplegar sin la validación con cuenta de prueba argentina.

---

[Ideas](./README.md) · [Índice docs](../00-indice.md)
