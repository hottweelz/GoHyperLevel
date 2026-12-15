import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  const invoice = await t.api.put('/api/invoice-settings', { invoice_language: 'de-DE', country: 'DE' });
  expect(invoice.status).toBe(200);
  const created = await t.api.post('/api/ads/rules', { metric: 'leads', op: '>', value: 2, window_days: 3, action: 'pause' });
  expect(created.status).toBe(200);
});

afterAll(async () => { await t.close(); });

describe('ad rule descriptions use the interface language', () => {
  it.each([
    ['en', 'Leads above 2 (last 3 days) → pause'],
    ['es', 'Leads por encima de 2 (últimos 3 días) → pausar'],
    ['de', 'Leads über 2 (letzte 3 Tage) → pausieren'],
  ])('returns the %s description while invoice language stays German', async (lang, expected) => {
    const response = await t.api.get('/api/ads/rules', { 'x-pghl-lang': lang });

    expect(response.status).toBe(200);
    expect(response.data.rules[0].text).toBe(expected);
  });

  it('formats the same monetary rule in the language of each write request', async () => {
    const create = await t.api.post('/api/ads/rules', {
      name: 'Budget', metric: 'spend', op: '>', value: 1250, window_days: 3, action: 'notify',
    }, { 'x-pghl-lang': 'es' });
    expect(create.status).toBe(200);
    expect(create.data.text).toBe('Gasto por encima de 12,50 moneda de la cuenta (últimos 3 días) → notificar');
    const edit = await t.api.raw(`/api/ads/rules/${create.data.id}`, {
      method: 'PATCH',
      headers: { cookie: t.api.cookie, 'content-type': 'application/json', 'x-pghl': '1', 'x-location-id': t.api.location, 'x-pghl-lang': 'en' },
      body: JSON.stringify({ action: 'pause' }),
    });
    expect(edit.status).toBe(200);
    expect(await edit.json()).toMatchObject({ name: 'Budget', text: 'Spend above 12.50 account currency (last 3 days) → pause' });
  });
});
