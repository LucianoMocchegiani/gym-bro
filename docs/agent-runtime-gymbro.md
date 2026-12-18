# Agent Runtime como servicio externo de GymBro

Agent Runtime tiene su propio repositorio y ciclo de despliegue: [github.com/LucianoMocchegiani/agent-runtime](https://github.com/LucianoMocchegiani/agent-runtime). GymBro no incluye su código, Compose ni variables de despliegue; solo lo consume por HTTP. Para instalarlo desde imágenes GHCR, seguí la guía y el Compose de despliegue mantenidos en ese repositorio.

## Integración

La imagen web de GymBro usa `NEXT_PUBLIC_AGENT_RUNTIME_URL`, configurada en GitHub Actions y embebida al construir la imagen. Debe apuntar a la URL HTTPS pública de Runtime. Cambiarla requiere volver a construir/publicar la imagen web.

Para consultar métricas de IA, la API de GymBro usa `AGENT_RUNTIME_USAGE_URL` (en VPS, por defecto `https://agent-runtime.faciliter.xyz/internal/usage/query`) y `RUNTIME_USAGE_QUERY_TOKEN`. Configurá el mismo secreto de al menos 32 caracteres en GymBro y Agent Runtime; mantenelo privado. El endpoint `GET /api/reports/ai-usage?from=<ISO>&to=<ISO>` requiere `reports.read`, consulta solo IDs STAFF compuestos del tenant autenticado y el rango `[from,to)`, y devuelve agregados sin contenido de chat. Sin secreto configurado responde 503. Esta pantalla muestra el consumo de usuarios STAFF, no el chat anónimo.

Los límites mensuales de tokens se configuran por plan en **Sistema → Planes de la plataforma**; vacío significa sin límite. Tras aplicar la migración de GymBro, cada contrato de tenant hereda el límite de su plan. La cuota es compartida entre usuarios del tenant. Los usuarios anónimos de la landing no pasan por esta introspección y no quedan cubiertos por esta cuota.

En la administración de Agent Runtime, configurá **Administración → Auth** para validar identidades contra la API pública de GymBro:

```json
{
  "authIntrospectUrl": "https://api.faciliter.xyz/api/auth/agent-runtime",
  "authMapping": {
    "userId": "userId",
    "email": "email",
    "name": "name",
    "aiQuotaScopeId": "tenantId",
    "aiQuotaTokenLimit": "aiQuotaTokenLimit",
    "aiQuotaPeriod": "aiQuotaPeriod"
  }
}
```

La introspección rechaza MEMBER o identidades sin tenant; compone `userId` con `[tenantId, profileType, userId]` y entrega además `tenantId`, `role`, `aiQuotaTokenLimit` y `aiQuotaPeriod` (`monthly` cuando hay límite configurado). Mapeá `aiQuotaScopeId` a `tenantId` para compartir la cuota y mantener `userId` como partición de conversaciones. Runtime reenvía al MCP el Bearer original para conservar los permisos. Las sesiones STAFF usan introspección; Runtime también admite `anon:<UUID>` sin introspección para el chat público.

En **Administración → MCP**, configurá la URL HTTPS pública del MCP de GymBro, por ejemplo `https://mcp.faciliter.xyz/mcp`, y la autenticación para reenviar el Bearer de cada petición, no una credencial estática. Los servicios están en redes de despliegue distintas: no uses nombres Docker como `api` o `mcp`. GymBro MCP acepta `anon:<UUID>` y para esos tokens publica exclusivamente `get_help`; los demás bearers conservan el conjunto STAFF. Para mantener las tarjetas de propuestas del drawer STAFF, habilitá en ese perfil `config.chat.confirmUserOnlyTools: true`.

## Migración del chat

El drawer STAFF y el asistente de la landing Faciliter usan Agent Runtime para conversaciones, mensajes y turnos. La landing crea y persiste en el navegador una sesión `anon:<UUID>`; Runtime reenvía ese Bearer al MCP, que aplica el conjunto público de herramientas. `chat-api` ya no forma parte del Compose de GymBro ni es un fallback; su código histórico y sus datos no se borran con este cambio.

El límite de uso contra abuso/costo que tenía `chat-api` aún no se reemplaza: hasta agregar rate limit de anónimos en Runtime, el acceso público a la landing puede generar costos sin ese tope. No expongas el servicio sin aceptar ese riesgo; protegé temporalmente el endpoint a nivel de infraestructura si hace falta. Validá CORS, autenticación MCP, herramientas disponibles y el flujo en staging antes de desplegar.
