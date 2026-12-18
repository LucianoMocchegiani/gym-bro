import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createGymbroMcpServer } from './server.js';
import { assistantWriteInstructions } from './tools/limits.js';

async function listTools(options: { modules?: string[]; publicOnly?: boolean } = {}) {
  const server = createGymbroMcpServer(options);
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    return new Set((await client.listTools()).tools.map(({ name }) => name));
  } finally {
    await client.close();
    await server.close();
  }
}

describe('MCP tool modules', () => {
  it('keeps Club tools out of an E-commerce-only tenant', async () => {
    const tools = await listTools({ modules: ['ecommerce'] });
    assert.ok(tools.has('get_cash_day'));
    assert.ok(tools.has('get_expenses_summary'));
    assert.ok(tools.has('get_help'));
    assert.ok(!tools.has('search_members'));
    assert.ok(!tools.has('list_sessions'));
    assert.ok(!tools.has('get_member_reports_summary'));
  });

  it('registers both module-specific tools when both modules are enabled', async () => {
    const tools = await listTools({ modules: ['club', 'ecommerce'] });
    assert.ok(tools.has('search_members'));
    assert.ok(tools.has('get_member_reports_summary'));
    assert.ok(tools.has('list_access_attempts'));
    assert.ok(tools.has('get_help'));
  });

  it('keeps assistant instructions relevant to the active modules', () => {
    const ecommerce = assistantWriteInstructions(['ecommerce']);
    assert.match(ecommerce, /No hay tools MCP de E-commerce/);
    assert.doesNotMatch(ecommerce, /Afiliados|puerta/i);
    assert.match(assistantWriteInstructions(['club']), /Afiliados/);
  });

  it('keeps the public server limited to general help', async () => {
    assert.deepEqual(
      [...(await listTools({ publicOnly: true }))],
      ['get_help'],
    );
  });
});
