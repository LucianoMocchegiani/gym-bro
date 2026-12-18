# gymbro-mcp

Sidecar Faciliter: traduce tools MCP → Nest con el Bearer del staff. **No** es el agente (eso es `chat-api`). Lecturas directas; crear/editar solo por **propuesta + botón** (C8, RN-ASI).

Diseño: [`docs/16-chat-mcp-diseno.md`](../docs/16-chat-mcp-diseno.md) · roadmap: [`docs/17-roadmap-chat-mcp.md`](../docs/17-roadmap-chat-mcp.md).

## Cómo se enchufa

`chat-api` es el Redis: portable, no sabe de GymBro. Este sidecar **sí** es GymBro: tools → `GET` Nest. Otra plataforma escribe **otro** MCP y apunta `CHAT_MCP_URL` ahí. El Bearer del staff viaja request a request; Nest autoriza.

## Env

```powershell
Copy-Item mcp\.env.example mcp\.env
```

| Variable | Default Compose | Notas |
|----------|-----------------|--------|
| `PORT` | `3011` | HTTP |
| `GYMBRO_API_URL` | `http://api:3001` | En el host: `http://localhost:3001` |

Cero secretos JWT: cada request MCP manda `Authorization: Bearer` y el sidecar lo reenvía a Nest.

## Compose

```powershell
docker compose up --build -d api mcp
```

- Health: `GET http://localhost:3011/health` → `{ status: "ok", gymbro: "up"|"down" }` (sin auth).
- MCP: `POST http://localhost:3011/mcp` (Streamable HTTP). Sin Bearer → 401.

## Tools (C3 + C6)

Las tools se registran al iniciar la sesión MCP según `GET /api/tenant/platform-modules` del tenant autenticado. **Comunes**, en ambos módulos: `get_cash_day`, `get_reports_summary`, `get_reports_series`, `get_expenses_summary`, `list_expenses`, `list_refund_requests`, `suggest_nav`, `search_staff`, tools de staff/roles y auditoría, gastos `propose_*`, `get_assistant_limits` y `confirm_proposal`. **Club** agrega afiliados (`search_members`, `get_member_account` y propuestas), `preview_member_access`, `list_access_attempts`, sesiones y reservas, débitos, servicios/packs y `get_member_reports_summary`. Los tenants con ambos módulos reciben los dos grupos. Las APIs mantienen sus propios permisos y guards; ocultar una tool no reemplaza la autorización.

Todavía no hay tools MCP específicas de **E-commerce** para productos, clientes o ventas. El grupo común sigue disponible y `get_help` ofrece el topic `ecommerce` si el módulo está activo. Al cambiar los módulos de un tenant, hay que abrir una sesión MCP nueva para refrescar la lista.

`get_help` carga artículos de `mcp/help/` y lista solo temas comunes y los correspondientes a los módulos activos. La landing pública, sin tenant, conserva la ayuda general. `guia.md` resume la guía canónica `web/content/docs/guia.md` (`/docs`). Cada pantalla o flujo nuevo requiere su artículo de ayuda; el chat no debe inventar funcionalidades.

**Escritura (C8):** las tools `propose_*` disponibles por módulo no escriben directamente: guardan una propuesta en memoria (2 min, un uso, atada a `tenantId:sub`) y devuelven la tarjeta. `confirm_proposal` (con `_meta` `chat/userOnly`, el modelo no la ve) la ejecuta ante el clic del staff vía `chat-api` `POST …/user-actions`. `get_assistant_limits` + instrucciones del server reflejan el módulo activo. Detalle: [`docs/16` §15](../docs/16-chat-mcp-diseno.md).

403 de Nest → texto de tool “No hay permiso para esta consulta.” Preview de ingreso **no** escribe `access_attempts`.

`get_reports_summary` sin `period` ni fechas → mes calendario actual (BA) y manda `from`/`to` a Nest. `get_reports_series` usa la misma resolución y suma `granularity` (`day|week|month|year`, semana desde el lunes); devuelve hasta 60 baldes y avisa si recortó.

## Smoke (host)

Con `api` + `mcp` arriba y seed reciente (Admin + Entrenador):

```powershell
cd mcp
npm run smoke
```

Login automático a `http://localhost:3001` (`admin@gymdeprueba.com` y `entrenador@gymdeprueba.com`). Overrides: `ACCESS_TOKEN`, `ACCESS_TOKEN_ENTRENADOR`, `GYMBRO_API_URL`, `TENANT_SLUG`.

Esperado: tools de lectura + `confirm_proposal` / `get_assistant_limits`; reportes `this_month` ≠ `last_month`; Admin puede caja y gastos; Entrenador recibe “no hay permiso” en caja/débitos/gastos y sí reportes + help.

Colección Postman aparte: `postman/GymBro.mcp.postman_collection.json` (health + initialize). El flujo completo de tools es el smoke.
