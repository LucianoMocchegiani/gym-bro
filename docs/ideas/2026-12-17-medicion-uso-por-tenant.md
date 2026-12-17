# Medición de uso por tenant

**Fecha:** 2026-12-17  
**Fuente:** Conversación con el usuario  
**Estado:** revisada  
**Tema:** plataforma multi-tenant / observabilidad  
**Relacionado:** [Agent Runtime como servicio externo](../agent-runtime-gymbro.md)

## Objetivo

Medir el uso y los indicadores de carga por **tenant**, sin asumir que cada tenant sea un gimnasio: puede ser un club, estudio, academia u otro tipo de organización. Esta etapa sirve para entender patrones y costos; todavía no define ni aplica límites comerciales o técnicos.

## Alcance de medición

Separar los datos en cuatro grupos para no confundir actividad de negocio con consumo técnico:

1. **Actividad y volumen funcional**
   - Entidades y operaciones relevantes ya presentes en GymBro: afiliaciones, sesiones/reservas, accesos, transacciones y archivos.
   - Usar conteos y tamaños lógicos que ya puedan derivarse de la base; no duplicar eventos de negocio solo para contabilizarlos.
   - Informar por separado cantidades activas, altas y actividad por período cuando el dato exista.

2. **Uso de la API**
   - Cantidad de solicitudes, latencia, errores y concurrencia por tenant y período.
   - Usar rutas normalizadas, sin query strings ni datos de la URL; evitar guardar cuerpos, IPs o identificadores personales como dimensión de análisis.
   - Atribuir el tenant solo desde el contexto autenticado del servidor, nunca desde el body o un header libre del cliente. Las solicitudes sin tenant válido deben quedar separadas como no atribuidas.

3. **Uso de IA (Agent Runtime)**
   - Solicitudes y turnos, proveedor/modelo, tokens de entrada/salida cuando los devuelva el proveedor, duración, errores, reintentos y herramientas invocadas.
   - Estimar costos con tarifas versionadas, indicando que es una estimación y no una factura del proveedor.
   - El Runtime recibe `tenantId` para sesiones autenticadas; el chat público `anon:<UUID>` no representa un tenant. Medirlo aparte como tráfico público/no atribuido, sin inventar una asociación.
   - No almacenar prompts, respuestas, nombres, correos ni el contenido de conversaciones en los datos de uso.

4. **Archivos y almacenamiento**
   - Medir bytes lógicos de archivos vinculados a cada tenant usando metadata que ya administra GymBro; distinguirlos de la ocupación y facturación real del proveedor de objetos.
   - La ocupación de la base de datos, CPU, RAM, red y carga del proveedor son métricas de infraestructura compartida. Mostrar su total por servicio/instante; no adjudicarlas artificialmente a tenants.

## Vista inicial

- Uso interno y restringido a personal autorizado de Faciliter.
- Filtros por tenant y período; totales y evolución temporal.
- Mostrar datos no atribuidos y cobertura de instrumentación, para detectar huecos.
- Distinguir explícitamente **uso funcional**, **uso medido del servicio** y **métricas compartidas de infraestructura**.
- No mostrarlo todavía a los tenants ni usarlo para bloquear acciones, cobrar excedentes o alterar planes.

## Etapas sugeridas

1. **Completar inventario y contrato de métricas:** confirmar en GymBro y Agent Runtime cómo viaja el tenant autenticado, qué datos de tokens entrega cada proveedor y qué metadatos de archivos existen. Elegir granularidad, período de retención y permisos de consulta.
2. **Instrumentar Agent Runtime:** registrar uso por tenant en el punto donde se conoce el resultado real de cada llamada al modelo; separar tráfico anónimo. No hacer depender la respuesta del chat de que la telemetría se haya guardado.
3. **Instrumentar GymBro API:** medir solicitudes después de resolver autenticación/tenant, y agregar conteos funcionales existentes sin cambiar sus operaciones. Evitar una escritura sincrónica adicional a la base por cada request; definir un mecanismo acotado y tolerante a fallos para agregar datos.
4. **Agregar archivos e infraestructura:** sumar bytes lógicos por tenant y métricas globales de servicios compartidos, conservando clara la diferencia entre ambas.
5. **Validar con uso representativo:** contrastar muestras, cobertura, costos y overhead; luego decidir alertas y si algún dato sirve para planes o cuotas.

## Criterios para pasar a implementación

- El tenant se obtiene de una identidad autenticada/verificada; no se confía en datos elegidos por el cliente.
- La telemetría no guarda contenido de conversaciones, datos de pago ni PII innecesaria.
- Una falla de métricas no interrumpe login, operaciones de negocio ni respuestas de IA.
- Las consultas administrativas tienen autorización y no permiten cruzar datos de tenants accidentalmente.
- Los reportes diferencian costo de IA estimado, almacenamiento lógico e infraestructura compartida.
- Tests cubren aislamiento entre tenants, tráfico anónimo/no atribuible y errores del registrador.

## No hacer todavía

- Aplicar topes, rate limits comerciales, cuotas de tokens o cobros por excedente.
- Decir que un número de afiliaciones garantiza cierto rendimiento.
- Atribuir CPU, memoria o consumo de base de datos compartida a un tenant sin medición que lo respalde.
- Guardar contenido de requests, conversaciones o datos personales para facilitar reportes.

## Siguiente paso sugerido

- [ ] Hacer una sesión breve de definición con el inventario de los dos repositorios; acordar métricas del primer corte y retención antes de agregar tablas o instrumentación.
- [ ] Implementar primero una etapa de medición sin límites ni cambios de plan.
