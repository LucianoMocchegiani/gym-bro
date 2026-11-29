import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { jsonResult } from '../slim.js';
import {
  helpTopicsForModules,
  type HelpTopic,
  PUBLIC_TOPICS,
} from './help-topics.js';

function helpDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'help');
}

function isTopic(value: string): value is HelpTopic {
  return (PUBLIC_TOPICS as readonly string[]).includes(value);
}

/**
 * Artículos en `mcp/help/`. Staff recibe temas de sus módulos; landing pública recibe todos.
 */
export function registerHelpTools(
  server: McpServer,
  modules?: readonly string[],
): void {
  const topics = helpTopicsForModules(modules);
  const aliases: Record<string, HelpTopic> = {
    mp: 'mercadopago',
    comision: 'mercadopago',
    comisiones: 'mercadopago',
    transferencia: 'caja',
    descuento: 'caja',
    descuentos: 'caja',
    documentos: 'carpeta',
    folder: 'carpeta',
    rutina: 'carpeta',
    rutinas: 'carpeta',
    importar: 'migracion',
    importacion: 'migracion',
    migrar: 'migracion',
    excel: 'migracion',
    planilla: 'migracion',
    egresos: 'gastos',
    gasto: 'gastos',
    zkteco: 'puerta',
    molinete: 'puerta',
    acceso: 'puerta',
    notificaciones: 'avisos',
    mails: 'avisos',
    bandeja: 'avisos',
    aplicacion: 'app',
    celular: 'app',
    login: 'cuenta',
    contraseña: 'cuenta',
    password: 'cuenta',
    eliminar: 'cuenta',
    contratar: 'plan',
    suscripcion: 'plan',
    empezar: 'plan',
    precio: 'plan',
    precios: 'plan',
    tienda: 'ecommerce',
    productos: 'ecommerce',
    carrito: 'ecommerce',
  };

  server.registerTool(
    'get_help',
    {
      title: 'Ayuda Faciliter',
      description:
        `Artículos de ayuda en español. Temas disponibles para esta sesión: ${topics.join(', ')}. Error/bug/humano → soporte. No cobra ni edita.`,
      inputSchema: {
        topic: z
          .string()
          .optional()
          .describe('Tema fijo. Vacío lista los disponibles para este tenant.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ topic }) => {
      const key = topic?.trim().toLowerCase();
      if (!key) {
        return jsonResult({ topics, hint: 'Pasá topic con uno de esos valores.' });
      }
      const resolved = aliases[key] ?? key;
      if (!isTopic(resolved) || !topics.includes(resolved)) {
        return jsonResult({
          error: isTopic(resolved)
            ? 'tema no disponible para los módulos activos'
            : 'topic desconocido',
          topics,
        });
      }
      try {
        const markdown = await readFile(join(helpDir(), `${resolved}.md`), 'utf8');
        return jsonResult({ topic: resolved, markdown: markdown.trim() });
      } catch {
        console.error(`help missing: ${resolved}`);
        return jsonResult({ error: 'artículo no disponible', topics });
      }
    },
  );
}
