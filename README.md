# Faciliter

Plataforma SaaS multi-tenant de afiliaciones (gyms, clubes y estudios) en Argentina.

## Documentación

La definición de producto (C-producto) está en [`docs/`](./docs/00-indice.md).

Punto de entrada: [docs/00-indice.md](./docs/00-indice.md)

Roadmap del MVP: [docs/11-roadmap-mvp.md](./docs/11-roadmap-mvp.md)  
Prioridades para cerrar/vender: [docs/18-prioridades-cierre-mvp.md](./docs/18-prioridades-cierre-mvp.md)

Diseño acceso OID4 (Kuatia): [docs/12-acceso-quark-oid4-diseno.md](./docs/12-acceso-quark-oid4-diseno.md)  
Issuer/verifier compartidos en Kuatia: ver sección Kuatia abajo.

## Estructura

```text
api/                 # NestJS — puerto 3001 — GET /api/health
web/                 # Next.js — puerto 3000
chat-api/            # Hono — puerto 3010 — GET /health (asistente, post-MVP)
mcp/                 # Sidecar MCP Faciliter — puerto 3011 — GET /health (tools A–D, C3+C6)
mobile/              # Flutter (fuera de Docker)
postman/             # Colección Nest + chat-api + mcp + environment
docker-compose.yml   # postgres + redis + api + web + chat-api + mcp (imágenes de build)
docker/              # pgAdmin + init Postgres (database `chat`)
ssi-quark/           # README redirect → identity-core-dart/
identity-core-dart/  # Package Flutter wallet (holder SSI; Isar community)
docs/
git-hooks/
```

Cada app tiene su propio manifest y su propio `.env`. **No** hay `package.json` ni `.env` en la raíz.

Requisitos: **Docker Desktop** (o Engine + Compose). Fuera de Docker: **Node.js 24 (Active LTS)** y **Flutter** si corrés apps en el host.

## Docker Compose

Imágenes compiladas (sin hot-reload). Postgres/Redis solo en localhost. pgAdmin comentado.

1. Env por app (Compose los lee desde cada carpeta):

```powershell
Copy-Item api\.env.example api\.env
Copy-Item web\.env.example web\.env
Copy-Item chat-api\.env.example chat-api\.env
Copy-Item mcp\.env.example mcp\.env
```

Completá en `api/.env` las claves y wallet IDs de Kuatia (`KUATIA_*`).

2. Levantá GymBro:

```powershell
docker compose up --build
```

Agent Runtime usa un Compose y un entorno propios; para levantarlo en local ver [su guía](./docs/agent-runtime-gymbro.md).

Servicios:

| Servicio | URL / puerto |
|----------|----------------|
| Web | http://localhost:3002 — landing; http://demo.localhost:3002 — Admin Staff; http://admin.localhost:3002 — plataforma (tenant `admin`) |
| API health | http://localhost:3001/api/health |
| chat-api health | http://localhost:3010/health |
| chat-api hilos | `GET/POST /v1/conversations` (JWT Staff; C2) |
| chat-api mensajes | `GET/POST /v1/conversations/:id/messages` (stream + historial; C4) |
| Admin asistente | Burbuja abajo a la derecha en Staff (`NEXT_PUBLIC_CHAT_API_URL`; C5) |
| mcp health | http://localhost:3011/health |
| mcp tools | `POST /mcp` Streamable HTTP (JWT Staff; C3+C6 lectura A–D; C8 propuestas con confirmación) |
| Kuatia | URLs públicas del producto (ver `KUATIA_*_BASE_URL` en `api/.env`) |
| Postman | [`postman/`](./postman/) |
| Postgres | `localhost:5433` → contenedor `5432` (user/pass `gymbro`; databases `gymbro` y `chat`; solo loopback) |
| Redis | `localhost:6379` (solo loopback) |

### Kuatia (OID4VCI + OID4VP)

Modelo: **1 producto** Faciliter → **1 issuer + 1 verifier** compartidos para todos los gyms. Distinción por claims (`tenantId`, `packId`). Docs: [kuatia.xyz/docs](https://kuatia.xyz/docs).

1. Creá el producto en la consola Kuatia; copiá API keys (`iss_live_…` / `ver_live_…`) y `walletId` a `api/.env`.
2. Compose **no** levanta issuer/verifier locales.
3. Crear un gym solo persiste Faciliter; **no** hay provision/bind por tenant. Wallets = env `KUATIA_*`.
4. Create/update de pack → `PATCH` metadata del issuer compartido (`pack_{id}` / `urn:faciliter:pack:{id}`; soft-fail → `packs.kuatia_*`).
5. Pack APPROVED → offer OID4VCI; puerta → OID4VP contra el verifier compartido (auth `x-api-key`).

Deuda rename/SDK: [docs/15-kuatia-deuda-rename.md](./docs/15-kuatia-deuda-rename.md).
Parar:

```powershell
docker compose down
```

Si venías del Compose de dev (contenedores `postgres` / `api` / `web`): `docker compose down` y, si hace falta, `docker rm postgres api web redis pgadmin chat-api mcp`.

No hay hot-reload: un cambio de código pide `docker compose up --build -d`, o las apps con `npm run start:dev` / `next dev` en el host (Postgres en `localhost:5433`).

`NEXT_PUBLIC_*` de web se bakean en el **build**. Defaults = local (`localhost:3001` / `:3002` / `:3010`). En VPS, un `.env` junto a `docker-compose.yml` (o `export`) y rebuild de `web`.

Después de `down -v` la DB queda vacía: la API migra sola; el seed es a mano. Checklist: [docs/13-setup-db-desde-cero.md](./docs/13-setup-db-desde-cero.md).

```powershell
docker compose exec api npm run prisma:seed
```

### Base de datos (Prisma)

ORM: **Prisma 6** en `api/prisma/` (Prisma 7 queda diferido: exige ESM + driver adapters poco amigables con Nest CJS). Ver [docs/13-setup-db-desde-cero.md](./docs/13-setup-db-desde-cero.md).

```powershell
# Crear migración nueva (host; DATABASE_URL → localhost:5433):
cd api
npm run prisma:migrate
docker compose up --build -d api

# Seed (plataforma `admin` + demo); no corre al arrancar.
# Necesita Node 24: el del host no soporta --experimental-strip-types.
docker cp api/prisma/seed.ts facilitation-api:/app/prisma/seed.ts
docker exec facilitation-api sh -c "cd /app && npx prisma db seed"
```

Health con DB: `GET /api/health` → `{ status, database, checkedAt }`.

chat-api (asistente, post-MVP): Prisma 6 en `chat-api/prisma/`, database **`chat`** en el mismo Postgres. Cero strings `GYMBRO_*`. Cómo enchufarlo: [`chat-api/README.md`](./chat-api/README.md) · implementación: [`chat-api/docs/`](./chat-api/docs/00-indice.md) · diseño: [docs/16-chat-mcp-diseno.md](./docs/16-chat-mcp-diseno.md).

```powershell
# chat-api migra al arrancar; esto es opcional si hace falta reaplicar:
docker compose exec chat-api npx prisma migrate deploy
```

Health: `GET http://localhost:3010/health` → `{ status, database, checkedAt }` (`200` ok / `503` DB down).

Hilos (C2): `Authorization: Bearer` Staff. Introspecta `AUTH_INTROSPECT_URL` (`GET /api/auth/me`). `GET/POST /v1/conversations`, `GET/PATCH/DELETE /v1/conversations/:id` (DELETE archiva). Member → 403.

Mensajes (C4/C7): `POST /v1/conversations/:id/messages` body `{ "text" }` → UI Message Stream (OpenRouter + MCP con el mismo Bearer). `GET …/messages` lista user/assistant/tool. Clave real en `OPENROUTER_API_KEY`. Título automático + abort.

Drawer Admin (C5/C7): burbuja Asistente abajo a la derecha (no va en el topbar). Título automático (editable), Parar, chips de `links` hacia pantallas Admin. `NEXT_PUBLIC_CHAT_API_URL` se bakea en el build de web. Panel por túnel (`https://{slug}.faciliter.xyz`): `CORS_APP_DOMAIN` en `chat-api/.env` (mismo criterio que Nest) y recrear `chat-api`.

MCP Faciliter (C3+C6+C8): sidecar `mcp/` en Compose (`:3011`). `GET /health` (sin auth). Tools de lectura A–D vía `POST /mcp` con el mismo JWT Staff; crear/editar solo por propuesta que el staff confirma con un botón (`POST /v1/conversations/:id/user-actions` en chat-api, RN-ASI). Nest sigue autorizando. README: [`mcp/README.md`](./mcp/README.md). Smoke: `cd mcp; npm run smoke` (Admin + Entrenador seed).

### Auth (JWT + refresh)

Seed y credenciales: [docs/13-setup-db-desde-cero.md](./docs/13-setup-db-desde-cero.md) · [docs/credenciales-demo.md](./docs/credenciales-demo.md).

| Perfil | Endpoint | Seed |
|--------|----------|------|
| Plataforma | `POST /api/auth/staff/login` (+ `tenantSlug: "admin"`) | `admin@faciliter.xyz` / `ChangeMe123!` |
| Identity (app) | `POST /api/auth/identity/login` | mismo mail/pass seed, **sin** tenant |
| Google (app) | `POST /api/auth/google` | `{ "idToken" }` — `GOOGLE_OAUTH_CLIENT_IDS` |
| Staff (Admin) | `POST /api/auth/staff/login` (+ `tenantId`) | `admin@gymdeprueba.com` / `ChangeMe123!` (también `entrenador@gymdeprueba.com`) |

No existe un perfil `SUPER` ni `POST /api/auth/super/login`: la plataforma es el tenant `admin` (rol `super-admin`) y entra por el login de staff. La ruta `POST /api/auth/super/impersonate` conserva el nombre histórico pero exige un token del tenant `admin`.
| Afiliado | `POST /api/auth/member/login` (+ `tenantId`) | `socio@gymdeprueba.com` / `ChangeMe123!` |

Detalle (bodies, tenant id): [`docs/credenciales-demo.md`](./docs/credenciales-demo.md).

Tenant demo id: `00000000-0000-4000-8000-000000000001`. App: `GET /api/auth/memberships` + `POST /api/auth/select-context`. También: `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` (Bearer; staff/member traen `tenantId`).

Rutas de negocio: `@RequireTenantAuth()` + `@CurrentTenant()` (tenant solo del JWT). Permisos staff: `@RequirePermission('…')` (Admin seed tiene el catálogo). La plataforma opera un gym impersonando (`POST /api/auth/super/impersonate` + cookie, canje `POST /api/auth/from-handoff` en el subdominio del gym); no hay espejos `/api/tenants/:tenantId/...` de negocio (salvo `GET .../staff`).

Plataforma (tenant `admin`): `POST /api/tenants` requiere `ownerEmail` / `ownerPassword` (+ `ownerName` opcional); crea branch, roles y owner con rol Admin. Roles del gym: `GET|POST|PATCH /api/roles` (Staff, `roles.write`). Asignar roles: `PUT /api/staff/:staffId/roles`. La plataforma lista el staff de un gym con `GET /api/tenants/:billingTenantId/staff` e impersona. Caja de plataforma: `POST /api/tenants/:billingTenantId/transaction-items/{cash,mp}/cart` (solo `PACK`; la transacción va con `memberId: null` → `ContractType.TENANT`). Resumen para el dashboard: `GET /api/tenants/platform`. Afiliados: `GET|POST|PATCH /api/members` (Staff: `members.read` / `members.write`; status con `members.deactivate`); estado de cuenta `GET /api/members/:memberId/account` y `GET /api/me/account`. Sesiones: `GET|POST|PATCH /api/sessions`, `PATCH /api/sessions/:id/capacity` (ampliar cupo, CU-SER-005) y reglas semanales `GET|POST|PATCH /api/session-recurrence-rules` (`sessions.write`). Reservas con crédito: Member `POST|GET /api/me/reservations`, `PATCH /api/me/reservations/:id/status` (cancelar en ventana); Staff `POST /api/members/:memberId/reservations` (crédito), `PATCH /api/reservations/:id/status` (`reservations.write`). Lista de espera: Member `POST|GET /api/me/waitlist`, `PATCH .../status`; Staff `POST /api/members/:id/waitlist`, `GET /api/sessions/:id/waitlist` (`reservations.write`; promoción AUTO al cancelar/ampliar). Settings gym: `GET|PATCH /api/tenant-settings` (`tenant.settings.read/write`; `reservationCancellationHours`, `waitlistMode`, `allowLateSessionEntry`). Caja del día: `GET /api/cash-register/day` y arqueo `POST /api/cash-register/day/reconcile` (`cashier.operate`; timezone BA). Cuenta MP: «Conectar Mercado Pago» (OAuth) con `POST /api/mercadopago/account/oauth/start` y vuelta pública `GET /api/mercadopago/oauth/callback`; manual avanzado `PUT`; `GET|DELETE /api/mercadopago/account` + `POST .../test` (`mp.connect`; tokens cifrados, renovación diaria). Checkout MP: Member `POST /api/me/transaction-items/mp/cart`; Staff `POST /api/members/:id/transaction-items/mp/cart` (`members.write`; `items[]` PACK|DROP_IN → 1 Preference). Caja cash: `POST .../cash/cart`. Webhook `POST /api/webhooks/payment?tenantId=` (+ `/simulate` en stub). Devoluciones: Member `POST /api/me/transaction-items/:id/refund-requests`; Staff `POST /api/transactions/:id/refunds` (lote) y `POST /api/transaction-items/:id/refunds` (`transaction_items.refund`). Acceso puerta OID4VP: Staff `POST /api/access/oid4vp/request` + `GET /api/access/oid4vp/session/:id` + `GET /api/access-attempts` (`access.verify`); pase manual `POST /api/members/:id/access/manual-pass` (`access.manual_pass`). Settings: tolerancia deuda y multi-ingreso en `GET|PATCH /api/tenant-settings`. Comprobantes: Member `GET /api/me/receipts`; Staff `GET /api/transactions/:transactionId/receipt` (`members.read`). Servicios: `GET|POST|PATCH /api/services` (Staff, `catalog.write`). Packs: `GET|POST|PATCH /api/packs` … Contrataciones: alta de pack por Caja o MP; `POST /api/members/:memberId/contracts` con STUB → 400; re-oferta `POST /api/members/:memberId/credential-offers` (contrato vigente hoy, sin cobro); `PATCH /api/contracts/:contractId/status` → `CANCELLED` (pierde acceso/créditos); Member `GET /api/me/contracts`. Auditoría: `GET /api/audit-events`.

Probar con Postman: importá [`postman/`](./postman/) (colección Nest + `chat-api` + `mcp` + environment local). Los logins de la **API** guardan `accessToken` / `refreshToken`; **chat-api** y **mcp** reusan ese token.

> Nota: Postgres del Compose se publica en el host como `localhost:5433`. Desde el host, Prisma CLI usa ese puerto; dentro de Docker la API sigue con `postgres:5432`.

Mobile en el host (device USB / ADB):

```powershell
cd mobile
flutter pub get
flutter run
```

API default del afiliado: `https://api.faciliter.xyz`. Local: `--dart-define=API_BASE_URL=http://localhost:3001` + `adb reverse tcp:3001 tcp:3001`. Demo: `socio@gymdeprueba.com` / `ChangeMe123!`.
## Deploy con imágenes en Hostinger/VPS

`docker-compose.vps.yml` despliega GymBro desde imágenes GHCR y no compila código en el servidor. Agent Runtime se despliega por separado con `docker-compose.agent-runtime.vps.yml`, también desde GHCR. El workflow [publish-images.yml](./.github/workflows/publish-images.yml) construye API, web, auth-proxy y MCP al hacer push a `main` (o manualmente desde Actions) y publica `latest` y `sha-<commit>`.

Antes del primer build, configurá en **Settings → Secrets and variables → Actions → Variables** los valores públicos que Next incorpora a la imagen web: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_DOMAIN`, `NEXT_PUBLIC_WEB_PORT`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_AGENT_RUNTIME_URL` y `NEXT_PUBLIC_LOGIN_PROXY_URL`. El workflow tiene defaults de producción (`api.faciliter.xyz`, `faciliter.xyz`, `443`, `https://faciliter.xyz`, `agent-runtime.faciliter.xyz` y `login.faciliter.xyz`); definí variables para sobrescribirlos en staging u otros entornos. No pongas secretos en estas variables `NEXT_PUBLIC_*`.

Los paquetes GHCR se crean privados por defecto. En Hostinger configurá autenticación para `ghcr.io` usando un usuario de GitHub y un PAT clásico con alcance `read:packages`; guardalo en el gestor de credenciales, nunca en Compose ni en Git. Si Docker Manager no permite autenticar contra GHCR privado, detené el deploy y elegí explícitamente hacer públicos los paquetes antes de continuar.

Creá dos proyectos de Hostinger desde este repositorio: uno con `docker-compose.vps.yml` y otro con `docker-compose.agent-runtime.vps.yml`. Cada proyecto tiene su propio entorno. El entorno de GymBro usa [`.env.example`](./.env.example); el de Runtime usa `POSTGRES_PASSWORD`, `RUNTIME_CONFIG_ENCRYPTION_KEY`, `RUNTIME_ADMIN_PASSWORD` y, opcionalmente, `RUNTIME_ADMIN_USERNAME`, `RUNTIME_CORS_ORIGIN` y `RUNTIME_CORS_APP_DOMAIN` (ver [`agent-runtime/.env.example`](./agent-runtime/.env.example)). No hace falta repetir claves entre proyectos. Conservá las credenciales actuales: las contraseñas deben seguir coincidiendo con sus respectivos volúmenes; mantener `RUNTIME_CONFIG_ENCRYPTION_KEY` protege los secretos cifrados de Runtime; conservar `JWT_ACCESS_SECRET` evita invalidar sesiones y `MP_CREDENTIALS_SECRET` permite descifrar credenciales de Mercado Pago ya guardadas. Generá contraseñas alfanuméricas (por ejemplo `openssl rand -hex 32`) para interpolarlas en `DATABASE_URL` sin codificación URL. Configurá también las credenciales R2 y Google OAuth existentes. `IMAGE_TAG` permite fijar `latest` (default) o una etiqueta `sha-<commit>`. Los `NEXT_PUBLIC_*` del web se incorporan al construir la imagen en GitHub Actions; cambiarlos requiere reconstruir/publicar esa imagen, no alcanza con el entorno del VPS.

Como son proyectos independientes, el panel o reverse proxy debe publicar Runtime por HTTPS y Runtime debe conectarse a GymBro por URLs públicas HTTPS: configurá la introspección con `https://api.faciliter.xyz/api/auth/agent-runtime` y MCP con la URL HTTPS que publiques para `/mcp` (por ejemplo `https://mcp.faciliter.xyz/mcp`). Para actualizar cada proyecto, hacer pull y recrear sus servicios por separado. No cambies contraseñas sin rotarlas también en la base correspondiente.

**Separación segura:** hacé backup antes de mover el Runtime existente. El nuevo Compose reutiliza el volumen Docker `faciliter_agent_runtime_data`. Antes de iniciar el proyecto nuevo, detené y eliminá únicamente los contenedores anteriores (`faciliter-agent-runtime`, `faciliter-agent-runtime-postgres` y `faciliter-agent-runtime-migrate`); `docker rm -f` sobre esos contenedores no borra el volumen. Nunca uses `docker compose down -v` ni elimines el volumen. La imagen de API conserva el comportamiento actual de ejecutar `prisma migrate deploy` al arrancar, así que restaurá y validá la base principal antes de iniciar GymBro.

## Sin Docker (apps en el host)

### API

```powershell
cd api
Copy-Item .env.example .env
# En .env usá localhost en DATABASE_URL / REDIS_URL si Postgres/Redis están en Docker
npm install
npm run prisma:migrate
npm run prisma:seed
npm run start:dev
```

### Web

```powershell
cd web
Copy-Item .env.example .env
npm install
npm run dev
```

## CI

En push y PR a `main`, GitHub Actions corre lint + build de `api/` y `web/`, y typecheck de `chat-api/` y `mcp/` (Node 24). Workflow: [`.github/workflows/ci.yml`](./.github/workflows/ci.yml). Ver el check en la pestaña **Actions** del repo o en el commit/PR.

Local (mismo criterio que CI):

```powershell
cd api; npm ci; npm run lint:check; npm run build
cd ../web; npm ci; npm run lint; npm run build
cd ../chat-api; npm ci; npm run typecheck
cd ../mcp; npm ci; npm run typecheck
```

## Flujo de trabajo para agentes

- Skills: [`.cursor/skills/`](./.cursor/skills/)
- Entrada: `@.cursor/skills/gymbro-context/SKILL.md` + la tarea
- Al cerrar: confirmación → commit/push (sin Co-authored-by Cursor) → `docs/tareas-terminadas/`

## Git hook (sin Co-authored-by de Cursor)

```powershell
Copy-Item -Force git-hooks\commit-msg .git\hooks\commit-msg
```

Detalle: [`git-hooks/README.md`](./git-hooks/README.md).
