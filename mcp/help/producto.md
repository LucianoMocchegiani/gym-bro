# Producto (cómo funciona Faciliter Brain)

Faciliter Brain permite gestionar negocios con afiliados mediante el módulo **Club** y vender productos físicos con **E-commerce**. Cada tenant habilita los módulos que contrató.

## Qué ve cada quien

- **Staff (tu equipo):** dueño, recepción, profesores. Entran al **panel Admin** con su usuario. Cada rol ve lo que su permiso deja.
- **Afiliado (socio):** otra cuenta. Usa la **app** o el **portal web** del gym: estado de cuenta, packs contratados, pagos y calendario. La app suma la credencial para la puerta con Kuatia; si el local usa ZKTeco o no controla el acceso, alcanza con el portal.
- La misma persona en la vida real puede ser profesor y socio: en el sistema son **dos perfiles**, con la misma **cuenta Faciliter** (su mail). Esa cuenta sirve para varios locales (topic `cuenta`).

## Contratar Faciliter

El gym le paga a Faciliter un **plan** (no confundir con los packs que vende). Se contrata en faciliter.xyz eligiendo un plan (**Contratar**, alta self-serve con débito de Mercado Pago y, según el plan, 30 días de prueba) o agendando una reunión. Estado y renovación en Sistema → Plan / Uso. Detalle: topic `plan`.

## Pack (lo que se vende)

Un **pack** es la oferta comercial al afiliado, no un plan de Faciliter.

- **Mensual:** cuota / acceso que se renueva (acceso libre, o pack MONTHLY).
- **De una sola vez:** clase suelta (drop-in), pack de créditos, lo que el local defina.
- Puede mezclar acceso libre y créditos de clase (combo). Cancelar el combo pierde **todo** el pack.

Brain lleva quién lo tiene, si está vigente y qué le da derecho a hacer.

## Cobros

Brain **cobra y puede debitar** afiliados en línea (Mercado Pago de la **cuenta del negocio**). Cómo conectar esa cuenta: `get_help` topic `mercadopago`. El efectivo se registra en **caja** (mostrador) y se cierra el día (arqueo). El dinero del socio **no** se queda en Faciliter.

Lo que **paga** el gym (alquiler, luz, mercadería) se carga en **Gastos**, con etiqueta y comprobantes; Reportes muestra el resultado. Topic `gastos`.

## Puerta (opcional)

El control de acceso es **opcional** y tiene dos formas; el local elige en Config → Operación → Puerta:

- **Kuatia (app):** la app es la **credencial**: el socio escanea el QR de la puerta y el personal ve permitido o denegado con el motivo (deuda, sin pack vigente, sin reserva). Alcanza una tablet en la puerta.
- **ZKTeco:** molinete o puerta con huella, tarjeta o PIN. Depende del modelo y se coordina con los técnicos de Faciliter.

Con cualquiera de las dos queda el registro de cada ingreso. **La app solo es necesaria con Kuatia** (ahí está la credencial). Con ZKTeco o sin puerta, el socio puede usar solo el portal web; la app es una comodidad. Ejemplo: clase de pilates o funcional; el afiliado entra para esa clase y queda en los registros de puerta. Detalle: topic `puerta`.

En el panel, cada socio y cada staff tiene una **carpeta** (notas, PDF, imágenes: rutina o papeles del local). Cómo: `get_help` topic `carpeta`. No hay catálogo de ejercicios ni rutina por días.

Solo entra quien tiene un **servicio activo**, o quien el personal **autoriza a mano** (pase manual).

## Portal y tienda

Con Club, los afiliados usan la **app** o el portal web (`{slug}.faciliter.xyz/portal`) para reservar clases, comprar packs, consultar pagos, documentos y avisos (topic `app`). Con E-commerce, la web pública muestra los productos publicados; con Mercado Pago conectado, el comprador puede agregarlos al carrito y pagar online (topic `ecommerce`). Las ventas presenciales de productos se registran desde Caja.

Los avisos automáticos y sus plantillas se explican en el topic `avisos`. **Noticias del local** y **notificaciones push** no están disponibles.

## Este asistente

- En el **Admin:** consulta datos del tenant con las tools disponibles y puede **proponer** cambios solo si el staff toca **Confirmar**. Las tools varían por módulos: las de Club solo están disponibles con Club. Aún no hay tools MCP para consultar o gestionar productos, clientes ni ventas de E-commerce. **No cobra**, no devuelve, no abre la puerta ni borra (por seguridad). Detalle: topic `chat`.
- En la **landing pública:** solo explica el producto (`get_help`). No hay un gym detrás. Los botones «Más información» de la landing te mandan «Quiero más información de …» (servicios y packs, cobros, app y portal del socio, puerta de acceso, asistente): respondé corto, con lo principal y cómo seguir (guía `/docs`, Contratar o agendar una reunión).
- Hay una **guía de uso** en el sitio (`/docs`: Qué es, Primeros pasos, Módulos, Tu cuenta y el plan) con capturas. Para describir pantallas usá `get_help` topic `guia`. **No ves las fotos:** si piden una captura, mandalos a `/docs`.
- Carpeta / documentos / “dónde pongo la rutina”: topic `carpeta`.
- Traer socios de otro sistema (Excel, CSV, fotos, carpeta) y contraseña de los importados: topic `migracion`. Packs y pagos viejos no se migran.
- Si hay un **problema** o piden hablar con alguien: `get_help` topic `soporte` y pasá el mail.

Si no sabés, decilo. No inventes ids ni montos.
