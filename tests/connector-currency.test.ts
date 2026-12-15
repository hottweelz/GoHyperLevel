import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createLocation } from '../server/modules/core.js';
import { startTestApp } from './helpers.js';

const root = join(import.meta.dirname, '..', 'integrations');
const Zapier = createRequire(import.meta.url)(join(root, 'zapier/index.js'));
const makeModule = (name: string) => JSON.parse(readFileSync(join(root, `make/modules/${name}.json`), 'utf8'));
const actions = [
  { zap: 'create_opportunity', make: 'createOpportunity', amount: 'value' },
  { zap: 'create_invoice_draft', make: 'createInvoiceDraft', amount: 'price' },
];

describe('connector currency', () => {
  it.each(actions)('$zap exposes optional currency and neutral amount labels', ({ zap, make, amount }) => {
    const zfields = Zapier.creates[zap].operation.inputFields;
    const mfields = makeModule(make).expect;
    for (const fields of [zfields, mfields]) {
      const field = fields.find((f: any) => (f.key ?? f.name) === 'currency');
      expect(field).toBeDefined();
      expect(field.required).toBe(false);
      expect(field.default).toBeUndefined();
      const flat = fields.flatMap((f: any) => f.children ?? f.spec?.spec ?? [f]);
      expect(flat.find((f: any) => (f.key ?? f.name) === amount).label).not.toMatch(/[€$]/);
    }
  });

  it.each(['zapier', 'make'])('%s sends explicit currency and preserves location defaults through HTTP', async (connector) => {
    const t = await startTestApp();
    try {
      await t.setup();
      const eur = t.api.location;
      const usd = createLocation(t.app.db, 'USD location', 'America/New_York', { settings: { invoices: { default_currency: 'USD' } } }).id;
      for (const [location, currency, fallback] of [[eur, 'USD', 'EUR'], [usd, 'EUR', 'USD']]) {
        t.api.setLocation(location);
        const key = (await t.api.post('/api/api-keys', { name: `${connector}-${currency}` })).data.key;
        const bundle: any = { authData: { base_url: t.base, api_key: key }, inputData: {} };
        const z: any = { request: async (opts: any) => {
          let req = { headers: {}, ...opts };
          for (const fn of Zapier.beforeRequest) req = fn(req, z, bundle);
          const response = await fetch(req.url, { method: req.method, headers: req.headers, body: JSON.stringify(req.body) });
          const data = await response.json();
          expect(response.status, JSON.stringify(data)).toBe(200);
          return { data };
        } };
        for (const action of actions) {
          const input: any = { email: `${connector}-${currency}@example.test`, ...(action.amount === 'value' ? { value: 12 } : { items: [{ name: 'Item', qty: 1, price: 12.5 }] }) };
          for (const selected of [currency, undefined]) {
            const supplied = { ...input, ...(selected ? { currency: selected } : {}) };
            let result: any;
            if (connector === 'zapier') {
              // Only fields in the actual Zapier schema can be configured by an automation.
              const allowed = Zapier.creates[action.zap].operation.inputFields.map((f: any) => f.key);
              result = await Zapier.creates[action.zap].operation.perform(z, { ...bundle, inputData: Object.fromEntries(Object.entries(supplied).filter(([k]) => allowed.includes(k))) });
            } else {
              const module = makeModule(action.make);
              expect(module.communication.body).toBe('{{parameters}}');
              const allowed = module.expect.map((f: any) => f.name);
              const parameters = Object.fromEntries(Object.entries(supplied).filter(([k]) => allowed.includes(k)));
              const response = await fetch(t.base + module.communication.url, { method: module.communication.method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(parameters) });
              result = await response.json();
              expect(response.status, JSON.stringify(result)).toBe(200);
            }
            const table = action.amount === 'value' ? 'opportunities' : 'invoices';
            const row = t.app.db.get<any>(`SELECT * FROM ${table} WHERE id = ?`, result.id);
            expect(row).toMatchObject({ currency: selected ?? fallback, location_id: location, ...(table === 'opportunities' ? { value: 12 } : { subtotal_cents: 1250 }) });
          }
        }
      }
    } finally { await t.close(); }
  });
});
