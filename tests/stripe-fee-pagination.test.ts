import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookStripeFees } from '../server/services/acc-autopost.js';
import { setStripeFetch } from '../server/services/stripe.js';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
const calls: URL[] = [];
let page: (index: number) => unknown;
const fees = (id: string) => bookStripeFees(t.app, t.api.location, { id, currency: 'eur', created: 1780000000 });
const entry = (id: string) => t.app.db.get<{ postings: string }>('SELECT postings FROM acc_entries WHERE source_key = ?', `stripe:payout:${id}:fees`);
const charge = (id: string) => ({ id, type: 'charge', currency: 'eur', fee: 7 });

beforeAll(async () => {
  setStripeFetch(async (url) => {
    const u = new URL(url);
    if (u.pathname === '/v1/account') return Response.json({ id: 'acct_test', country: 'DE' });
    if (u.pathname !== '/v1/balance_transactions') throw new Error('Unexpected provider request');
    calls.push(u);
    return Response.json(page(calls.length - 1));
  });
  t = await startTestApp();
  await t.setup();
  expect((await t.api.post('/api/accounting/setup', { standard: 'skr03' })).status).toBe(200);
  expect((await t.api.put('/api/stripe', { secret_key: 'sk_test_51FakeKeyForTests000abcd', webhook_secret: 'whsec_testSigningSecret0000000' })).status).toBe(200);
}, 60_000);
beforeEach(() => { calls.length = 0; });
afterAll(async () => {
  setStripeFetch();
  await t?.close();
});

describe('Stripe payout fees', () => {
  it('books all 1,001 charges exactly once across 11 pages', async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => charge(`txn_${i}`));
    page = (i) => ({ data: rows.slice(i * 100, (i + 1) * 100), has_more: i < 10 });
    const amount = await fees('po_large');
    expect(amount).toBe(7007);
    expect(JSON.parse(entry('po_large')!.postings)[0].amount_cents).toBe(7007);
    expect(await fees('po_large')).toBe(0);
    expect(calls).toHaveLength(11);
    calls.forEach((u, i) => {
      expect(u.searchParams.get('payout')).toBe('po_large');
      expect(u.searchParams.get('limit')).toBe('100');
      expect(u.searchParams.get('starting_after')).toBe(i ? `txn_${i * 100 - 1}` : null);
    });
  });

  it.each([
    ['empty continuation', { data: [], has_more: true }],
    ['missing page flag', { data: [charge('last')] }],
    ['repeated cursor', { data: [charge('first')], has_more: true }],
    ['overlapping pages', { data: [charge('first'), charge('last')], has_more: false }],
    ['missing fee', { data: [{ id: 'last', type: 'charge' }], has_more: false }],
    ['foreign currency', { data: [{ ...charge('last'), currency: 'usd' }], has_more: false }],
  ] as const)('rejects %s without committing a partial or duplicate total', async (name, invalid) => {
    const id = 'po_' + name.replaceAll(' ', '_');
    page = (i) => i === 0 ? { data: [charge('first')], has_more: true } : invalid;
    await expect(fees(id)).rejects.toThrow();
    expect(entry(id)).toBeUndefined();
    expect(calls).toHaveLength(2);
    page = () => ({ data: [charge('first'), charge('last')], has_more: false });
    expect(await fees(id)).toBe(14);
  });
});
