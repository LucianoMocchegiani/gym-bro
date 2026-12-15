# Agent Runtime y GymBro

Agent Runtime se despliega por separado de GymBro con `docker-compose.agent-runtime.vps.yml`. Tiene PostgreSQL y un volumen propios; no comparte tablas ni credenciales de la base principal. En producción, publicá Runtime detrás de HTTPS y permití los orígenes del frontend con `CORS_ORIGIN` o los subdominios tenant con `CORS_APP_DOMAIN`.

## Preparar y levantar

```sh
cp agent-runtime/.env.example agent-runtime/.env
# Completar secretos y CORS; no subir este archivo al repositorio.
docker compose --env-file agent-runtime/.env -f docker-compose.agent-runtime.vps.yml up -d
```

En PowerShell, usar `Copy-Item`. Generá las claves aleatorias con `openssl rand -hex 32`; usá la misma contraseña en `POSTGRES_PASSWORD` y en el `DATABASE_URL` del ejemplo. Respaldá `RUNTIME_CONFIG_ENCRYPTION_KEY`: cambiarla puede impedir descifrar secretos ya guardados. El volumen Docker de producción se llama `faciliter_agent_runtime_data`; no ejecutes `docker compose down -v` salvo que quieras borrar los datos.

Para Hostinger, configurá `docker-compose.agent-runtime.vps.yml` como un proyecto separado del proyecto `docker-compose.vps.yml`. Cargá en el entorno de Runtime solo `POSTGRES_PASSWORD`, `RUNTIME_CONFIG_ENCRYPTION_KEY` y `RUNTIME_ADMIN_PASSWORD`; opcionalmente, `RUNTIME_ADMIN_USERNAME`, `RUNTIME_CORS_ORIGIN` y `RUNTIME_CORS_APP_DOMAIN`. No reutilices ni cambies la contraseña de GymBro por obligación: cada despliegue tiene su propio entorno. Conservá el valor previo de Runtime si su volumen ya fue inicializado.

El puerto `3031` queda ligado a loopback del host. Configurá el reverse proxy para servir Runtime con HTTPS y apuntar a `127.0.0.1:3031`. `NEXT_PUBLIC_AGENT_RUNTIME_URL` se incorpora a la imagen web al compilarla en GitHub Actions y debe ser la URL HTTPS accesible desde el navegador; cambiarla requiere reconstruir/publicar la imagen web.

## Conectar identidad y MCP

Como los Compose no comparten una red Docker, Runtime debe llegar a GymBro por endpoints HTTPS públicamente accesibles. En `/admin` de Runtime, configurá **Administración → Auth** con la URL pública de la API:

```json
{
  "authIntrospectUrl": "https://api.faciliter.xyz/api/auth/agent-runtime",
  "authMapping": { "userId": "userId", "email": "email", "name": "name" }
}
```

Probar la introspección con un access token STAFF. El endpoint rechaza MEMBER o identidades sin tenant; compone `userId` con `[tenantId, profileType, userId]` y entrega además `tenantId` y `role`. Runtime reenvía al MCP el Bearer original, conservando permisos. Las sesiones STAFF siguen autenticándose mediante introspección; Runtime también admite `anon:<UUID>` sin introspección para el chat público.

En **Administración → MCP**, configurá la URL HTTPS pública del MCP, por ejemplo `https://mcp.faciliter.xyz/mcp`, con autenticación que reenvíe el Bearer de cada petición, no una credencial estática. Configurá DNS y reverse proxy para esa URL; no uses nombres Docker como `api` o `mcp`, porque pertenecen a la red privada del otro Compose. GymBro MCP acepta `anon:<UUID>` y para esos tokens publica exclusivamente `get_help`; los demás bearers conservan el conjunto STAFF. Para mantener las tarjetas de propuestas del drawer STAFF, habilitar en ese perfil `config.chat.confirmUserOnlyTools: true`.

## Migración del chat

El drawer STAFF y el asistente de la landing Faciliter usan Agent Runtime para conversaciones, mensajes y turnos. La landing crea y persiste en el navegador una sesión `anon:<UUID>`; Runtime reenvía ese mismo Bearer al MCP, que aplica el conjunto público de herramientas. `chat-api` se quitó del Compose de GymBro y ya no hay fallback a ese servicio; su código histórico y sus datos existentes no se borran con este cambio.

El límite de uso contra abuso/costo que tenía `chat-api` aún no se reemplaza: hasta agregar rate limit de anónimos en Runtime, el acceso público a la landing puede generar costos sin ese tope. No expongas el servicio sin aceptar ese riesgo; protegé temporalmente el endpoint a nivel de infraestructura si hace falta. Validá CORS, autenticación MCP, herramientas disponibles y el flujo en staging antes de desplegar.
