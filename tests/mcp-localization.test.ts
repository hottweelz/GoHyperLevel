import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MCP_ENGLISH } from '../server/services/mcp-en.js';
import { startTestApp } from './helpers.js';

type T = Awaited<ReturnType<typeof startTestApp>>;
let t: T;
let key = '';

async function rpc(method: string, params: unknown, headers: Record<string, string> = {}, query = '') {
  const response = await fetch(`${t.base}/mcp${query}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return (await response.json()) as any;
}

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  key = (await t.api.post('/api/agency/api-keys', { name: 'MCP localization' })).data.key;
});

afterAll(async () => {
  await t?.close();
});

describe('MCP discovery localization', () => {
  it('has English metadata for every built-in tool in the catalog', async () => {
    const tools = (await rpc('tools/list', {})).result.tools;
    expect(Object.keys(MCP_ENGLISH).sort()).toEqual(tools.map((tool: { name: string }) => tool.name).sort());
  });

  it('localizes invoice metadata by Accept-Language and keeps German as the default', async () => {
    const german = (await rpc('tools/list', {})).result.tools.find((tool: any) => tool.name === 'ghl_list_invoices');
    const english = (await rpc('tools/list', {}, { 'accept-language': 'en-US,en;q=0.9,de;q=0.8' })).result.tools.find((tool: any) => tool.name === 'ghl_list_invoices');

    expect(german.title).toBe('Rechnungen auflisten');
    expect(english.title).toBe('List invoices');
    expect(english.description.toLowerCase()).toContain('invoice');
    expect(english.annotations.title).toBe('List invoices');
    expect(english.name).toBe(german.name);
    expect(english.inputSchema).toEqual(german.inputSchema);

    const resultDe = await rpc('tools/call', { name: 'ghl_list_invoices', arguments: {} });
    const resultEn = await rpc('tools/call', { name: 'ghl_list_invoices', arguments: {} }, { 'accept-language': 'en' });
    expect(resultEn.result.content).toEqual(resultDe.result.content);
  });

  it('localizes compact discovery tools and invoice search results', async () => {
    const compact = (await rpc('tools/list', {}, { 'accept-language': 'en' }, '?tools=compact')).result.tools;
    expect(compact.map((tool: any) => tool.title)).toEqual(['Search tools', 'Run tool']);

    const search = await rpc('tools/call', { name: 'ghl_search', arguments: { query: 'invoice list' } }, { 'accept-language': 'en' }, '?tools=compact');
    const invoice = search.result.structuredContent.tools.find((tool: any) => tool.name === 'ghl_list_invoices');
    expect(invoice.title).toBe('List invoices');
    expect(invoice.description.toLowerCase()).toContain('invoice');
  });
});
