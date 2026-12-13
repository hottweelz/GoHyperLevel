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
    expect(english.inputSchema.required).toEqual(german.inputSchema.required);
    expect(Object.keys(english.inputSchema.properties)).toEqual(Object.keys(german.inputSchema.properties));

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
  it('localizes discovery instructions, schemas, and currency-neutral ad examples', async () => {
    const en = { 'accept-language': 'en-US' };
    const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } }, en, '?tools=compact');
    expect(init.result.instructions).toContain('Compact mode');
    const de = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } }, {}, '?tools=compact');
    expect(de.result.instructions).toContain('Kompaktmodus');
    const compact = (await rpc('tools/list', {}, en, '?tools=compact')).result.tools;
    expect(compact[0].inputSchema.properties.query.description).toContain('Keywords');
    const results = await rpc('tools/call', { name: 'ghl_search', arguments: { query: 'create deal' } }, en, '?tools=compact');
    const deal = results.result.structuredContent.tools.find((tool: any) => tool.name === 'ghl_create_opportunity');
    expect(deal.inputSchema.properties.location_id.description).toBe('Sub-account/project ID (from ghl_list_projects)');
    expect(deal.inputSchema.properties.currency.description).toContain('defaults to the sub-account currency');
    expect(MCP_ENGLISH.ghl_ads_create_campaign[1]).toContain('20 currency units');
    expect(MCP_ENGLISH.ghl_ads_update_budget[1]).toContain('35 currency units');
    expect(MCP_ENGLISH.ghl_calc_run[1]).toContain('amounts in the scenario currency');
  });

  it('translates every built-in schema description while preserving schema values', async () => {
    const german = (await rpc('tools/list', {})).result.tools;
    const english = (await rpc('tools/list', {}, { 'accept-language': 'en' })).result.tools;
    const neutral = new Set([
      'email, sms, chat, whatsapp …', 'Markdown', 'ISO 8601',
      'Meta: website | lead_form · Google: search | pmax',
      'Google: [{text, match: BROAD|PHRASE|EXACT}]', 'Meta: PURCHASE, LEAD …',
      '[{title, items:[{text, done?}]}]',
      '{freq: daily|weekly|monthly|yearly, interval?, weekdays?, mode?: due|completion, end?}',
      'contacts, segments, companies, deals, notes, tasks, templates, campaigns, forms, automations, products, courses, students, reference, tickets, articles, conversations, projects, comments, docs, objects, submissions, calendars, appointments, documents',
      'https://…', 'HH:MM',
    ]);
    function compare(de: any, en: any, path: string) {
      if (!de || typeof de !== 'object') { expect(en, path).toEqual(de); return; }
      expect(Object.keys(en).sort(), path).toEqual(Object.keys(de).sort());
      for (const key of Object.keys(de)) {
        if (key === 'description' && typeof de[key] === 'string') {
          if (!neutral.has(de[key])) expect(en[key], `${path}.description`).not.toBe(de[key]);
        } else if (key === 'default' || key === 'enum' || key === 'const' || key === 'examples') {
          expect(en[key], `${path}.${key}`).toEqual(de[key]);
        } else compare(de[key], en[key], `${path}.${key}`);
      }
    }
    expect(english.map((tool: any) => tool.name)).toEqual(german.map((tool: any) => tool.name));
    for (let i = 0; i < german.length; i++) compare(german[i].inputSchema, english[i].inputSchema, german[i].name);
  });

});
