# Agent Runtime como servicio externo de GymBro

Agent Runtime tiene su propio repositorio y ciclo de despliegue: [github.com/LucianoMocchegiani/agent-runtime](https://github.com/LucianoMocchegiani/agent-runtime). GymBro no incluye su código, Compose ni variables de despliegue; solo lo consume por HTTP. Para instalarlo desde imágenes GHCR, seguí la guía y el Compose de despliegue mantenidos en ese repositorio.

## Integración

La imagen web de GymBro usa `NEXT_PUBLIC_AGENT_RUNTIME_URL`, configurada en GitHub Actions y embebida al construir la imagen. Debe apuntar a la URL HTTPS pública de Runtime. Cambiarla requiere volver a construir/publicar la imagen web.

Para consultar métricas de IA, la API de GymBro usa `AGENT_RUNTIME_USAGE_URL` (por defecto `https://agent-runtime.faciliter.xyz/internal/usage/query`) y `RUNTIME_USAGE_QUERY_TOKEN`. Aplicá primero la migración de uso en Agent Runtime y configurá el mismo secreto de al menos 32 caracteres como `RUNTIME_USAGE_QUERY_TOKEN` en GymBro y Agent Runtime; mantenelo privado. El endpoint de GymBro `GET /api/reports/ai-usage?from=<ISO>&to=<ISO>` requiere `reports.read`, usa el rango `[from,to)` y consulta únicamente los IDs STAFF compuestos del tenant autenticado, incluidos los usuarios inactivos. Runtime conserva y devuelve agregados sin contenido de chat; esta consulta solo cubre turnos estándar de chat. Sin configuración del secreto, la ruta responde 503.

En la administración de Agent Runtime, configurá **Administración → Auth** para validar identidades contra la API pública de GymBro:

```json
{
  "authIntrospectUrl": "https://api.faciliter.xyz/api/auth/agent-runtime",
  "authMapping": { "userId": "userId", "email": "email", "name": "name" }
}
```

La introspección rechaza MEMBER o identidades sin tenant; compone `userId` con `[tenantId, profileType, userId]` y entrega además `tenantId` y `role`. Runtime reenvía al MCP el Bearer original para conservar los permisos. Las sesiones STAFF usan introspección; Runtime también admite `anon:<UUID>` sin introspección para el chat público.

En **Administración → MCP**, configurá la URL HTTPS pública del MCP de GymBro, por ejemplo `https://mcp.faciliter.xyz/mcp`, y la autenticación para reenviar el Bearer de cada petición, no una credencial estática. Los servicios están en redes de despliegue distintas: no uses nombres Docker como `api` o `mcp`. GymBro MCP acepta `anon:<UUID>` y para esos tokens publica exclusivamente `get_help`; los demás bearers conservan el conjunto STAFF. Para mantener las tarjetas de propuestas del drawer STAFF, habilitá en ese perfil `config.chat.confirmUserOnlyTools: true`.

## Migración del chat

El drawer STAFF y el asistente de la landing Faciliter usan Agent Runtime para conversaciones, mensajes y turnos. La landing crea y persiste en el navegador una sesión `anon:<UUID>`; Runtime reenvía ese Bearer al MCP, que aplica el conjunto público de herramientas. `chat-api` ya no forma parte del Compose de GymBro ni es un fallback; su código histórico y sus datos no se borran con este cambio.

El límite de uso contra abuso/costo que tenía `chat-api` aún no se reemplaza: hasta agregar rate limit de anónimos en Runtime, el acceso público a la landing puede generar costos sin ese tope. No expongas el servicio sin aceptar ese riesgo; protegé temporalmente el endpoint a nivel de infraestructura si hace falta. Validá CORS, autenticación MCP, herramientas disponibles y el flujo en staging antes de desplegar.
