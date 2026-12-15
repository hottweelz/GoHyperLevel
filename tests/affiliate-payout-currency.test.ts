import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { payoutCsv, sepaXml, type PayoutLine } from '../server/services/affiliates.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
let serial = 0;
beforeAll(async () => { t = await startTestApp(); await t.setup(); });
afterAll(async () => { await t.close(); });
async function fixture(extra: Record<string, unknown> = {}) {
  const p = (await t.api.post('/api/affiliates/programs', { name: `Currency ${++serial}`, ...extra })).data;
  const a = (await t.api.post('/api/affiliates', { program_id: p.id, email: `affiliate${serial}@example.com`, name: `Affiliate ${serial}`, iban: 'DE89370400440532013000' })).data;
  return { p, a };
}
function commission(a: any, currency: string, amount_cents: number, extra: Record<string, unknown> = {}) {
  const id = `currency-commission-${++serial}`;
  t.app.db.insert('affiliate_commissions', { id, location_id: t.api.location, program_id: a.program_id, affiliate_id: a.id, amount_cents, currency, status: 'approved', created_at: new Date().toISOString(), ...extra });
  return id;
}
const generate = (p: any) => t.api.post('/api/affiliates/payouts', { program_id: p.id });
const line: PayoutLine = { id: 'currency-line', name: 'Partner', email: 'partner@example.com', iban: 'DE89370400440532013000', bic: '', paypal: '', method: 'sepa', amount_cents: 5100, currency: 'EUR', reference: 'Commission' };

describe('affiliate payout currency boundaries', () => {
  it('creates separate USD and EUR payouts and assigns only same-currency commissions', async () => {
    const { p, a } = await fixture();
    commission(a, 'EUR', 6000); commission(a, 'USD', 7000);
    const r = await generate(p);
    expect(r.status).toBe(200);
    expect(r.data.created).toHaveLength(2);
    expect(r.data.created).toEqual(expect.arrayContaining([expect.objectContaining({ currency: 'EUR', amount_cents: 6000 }), expect.objectContaining({ currency: 'USD', amount_cents: 7000, method: 'manual' })]));
    for (const payout of r.data.created) expect(t.app.db.all('SELECT currency FROM affiliate_commissions WHERE payout_id = ?', payout.id)).toEqual([{ currency: payout.currency }]);
    expect((await generate(p)).data.created).toHaveLength(0);
  });
  it('does not combine below-threshold balances across currencies', async () => {
    const { p, a } = await fixture(); commission(a, 'EUR', 3000); commission(a, 'USD', 4000);
    const r = await generate(p);
    expect(r.data.created).toEqual([]);
    expect(r.data.skipped).toEqual(expect.arrayContaining([expect.objectContaining({ currency: 'EUR', threshold_cents: 5000 }), expect.objectContaining({ currency: 'USD', threshold_cents: 5000 })]));
  });
  it('applies the legacy threshold independently to each currency', async () => {
    const { p, a } = await fixture({ payout_threshold_cents: 2000 }); commission(a, 'EUR', 2500); commission(a, 'USD', 2500);
    const r = await generate(p);
    expect(r.data.created).toHaveLength(2);
    expect(r.data.created).toEqual(expect.arrayContaining([expect.objectContaining({ currency: 'EUR', amount_cents: 2500 }), expect.objectContaining({ currency: 'USD', amount_cents: 2500 })]));
    expect(r.data.skipped).toEqual([]);
    const zero = await fixture({ payout_threshold_cents: 0 });
    commission(zero.a, 'EUR', 1); commission(zero.a, 'USD', 1);
    expect((await generate(zero.p)).data.created).toHaveLength(2);
  });
  it('selects explicit thresholds per currency and retains them through patch', async () => {
    const { p, a } = await fixture({ payout_thresholds: { USD: 2000, CAD: 3000 } });
    expect(p.payout_thresholds).toEqual({ USD: 2000, CAD: 3000 });
    const patch = await t.api.patch(`/api/affiliates/programs/${p.id}`, { payout_thresholds: { USD: 2300, CAD: 3000 } });
    expect(patch.data.payout_thresholds).toEqual({ USD: 2300, CAD: 3000 });
    commission(a, 'USD', 2400); commission(a, 'CAD', 2900); commission(a, 'EUR', 4900);
    const r = await generate(p);
    expect(r.data.created).toHaveLength(1); expect(r.data.created[0]).toMatchObject({ currency: 'USD', amount_cents: 2400 });
    expect((await t.api.patch(`/api/affiliates/programs/${p.id}`, { payout_thresholds: { ZZZ: 100 } })).status).toBe(400);
    expect((await t.api.patch(`/api/affiliates/programs/${p.id}`, { payout_thresholds: { USD: -1 } })).status).toBe(400);
  });
  it('stores explicit manual currencies and rejects unsupported currencies without insertion', async () => {
    const { a } = await fixture();
    const r = await t.api.post('/api/affiliates/commissions', { affiliate_id: a.id, currency: 'usd', amount_cents: 6000 });
    expect(r.data).toMatchObject({ currency: 'USD', amount_cents: 6000 });
    const before = t.app.db.get('SELECT COUNT(*) AS n FROM affiliate_commissions WHERE affiliate_id = ?', a.id).n;
    expect((await t.api.post('/api/affiliates/commissions', { affiliate_id: a.id, currency: 'ZZZ', amount_cents: 6000 })).status).toBe(400);
    expect((await t.api.post('/api/affiliates/commissions', { affiliate_id: a.id, currency: null, amount_cents: 6000 })).status).toBe(400);
    expect(t.app.db.get('SELECT COUNT(*) AS n FROM affiliate_commissions WHERE affiliate_id = ?', a.id).n).toBe(before);
  });
  it('rejects unsupported historical commission currencies before any payout assignment', async () => {
    const { p, a } = await fixture(); const good = commission(a, 'EUR', 6000); const unknown = commission(a, 'ZZZ', 7000);
    expect((await generate(p)).status).toBe(400);
    expect(t.app.db.all('SELECT payout_id FROM affiliate_commissions WHERE id IN (?, ?)', good, unknown)).toEqual([{ payout_id: null }, { payout_id: null }]);
    expect(t.app.db.get('SELECT COUNT(*) AS n FROM affiliate_payouts WHERE affiliate_id = ?', a.id).n).toBe(0);
  });
  it('does not create an automatic commission for an unsupported invoice currency', async () => {
    const { a } = await fixture(); const contact = (await t.api.post('/api/contacts', { email: `buyer${serial}@example.com` })).data;
    t.app.db.insert('affiliate_referrals', { location_id: t.api.location, contact_id: contact.id, affiliate_id: a.id, program_id: a.program_id, created_at: new Date().toISOString() });
    const inv = (await t.api.post('/api/invoices', { contact_id: contact.id, items: [{ name: 'Sale', qty: 1, price_cents: 10000, tax_rate: 0 }] })).data;
    t.app.db.run("UPDATE invoices SET currency = 'ZZZ', status = 'paid' WHERE id = ?", inv.id);
    t.app.events.emit(t.api.location, 'invoice.paid', { invoice: inv }); await t.app.events.flush();
    expect(t.app.db.all('SELECT id FROM affiliate_commissions WHERE invoice_id = ?', inv.id)).toEqual([]);
  });
  it('exports separate CSV amounts and rejects non-EUR SEPA at the helper and route', async () => {
    expect(() => payoutCsv([{ ...line, currency: 'ZZZ' }])).toThrow(/currency/);
    const csv = payoutCsv([line, { ...line, id: 'usd-line', currency: 'USD', amount_cents: 7200 }]);
    expect(csv).toContain('"51,00",EUR'); expect(csv).toContain('"72,00",USD');
    const opts = { msgId: 'CURRENCY', executionDate: '2026-12-20' };
    expect(() => sepaXml({ name: 'Company', iban: line.iban }, [line, { ...line, currency: 'USD' }], opts)).toThrow(/EUR/);
    const { p, a } = await fixture(); commission(a, 'EUR', 6000); commission(a, 'USD', 7000);
    const payouts = (await generate(p)).data.created;
    await t.api.put('/api/invoice-settings', { iban: line.iban });
    const ids = payouts.map((o: any) => o.id).join(',');
    expect((await t.api.get(`/api/affiliates/payouts/sepa.xml?ids=${ids}`)).status).toBe(400);
    const eur = payouts.find((o: any) => o.currency === 'EUR');
    const xml = await t.api.get(`/api/affiliates/payouts/sepa.xml?ids=${eur.id}`);
    expect(xml.status).toBe(200); expect(xml.data).toContain('<InstdAmt Ccy="EUR">60.00</InstdAmt>');
    const exported = await t.api.get(`/api/affiliates/payouts/export.csv?ids=${ids}`);
    expect(exported.data).toContain('"60,00",EUR'); expect(exported.data).toContain('"70,00",USD'); expect(exported.data).toContain(',Manual,');
  });
  it('blocks export and marking paid for a historical payout that combines currencies', async () => {
    const { a } = await fixture(); const payout = `legacy-payout-${++serial}`;
    t.app.db.insert('affiliate_payouts', { id: payout, location_id: t.api.location, affiliate_id: a.id, amount_cents: 13000, currency: 'EUR', created_at: new Date().toISOString() });
    commission(a, 'EUR', 6000, { payout_id: payout }); commission(a, 'USD', 7000, { payout_id: payout });
    expect((await t.api.get(`/api/affiliates/payouts/export.csv?ids=${payout}`)).status).toBe(400);
    expect((await t.api.post(`/api/affiliates/payouts/${payout}/paid`)).status).toBe(400);
    expect((await t.api.del(`/api/affiliates/payouts/${payout}`)).status).toBe(200);
    const corrected = (await t.api.post('/api/affiliates/payouts', { program_id: a.program_id })).data.created;
    expect(corrected.map((o: any) => o.currency).sort()).toEqual(['EUR', 'USD']);
  });
  it('keeps a refund clawback in the original USD currency and out of EUR payout sums', async () => {
    const { p, a } = await fixture();
    const original = commission(a, 'USD', 6000, { invoice_id: `refund-${serial}`, original_cents: 6000 });
    const paid = (await generate(p)).data.created[0]; await t.api.post(`/api/affiliates/payouts/${paid.id}/paid`);
    const c = t.app.db.get('SELECT * FROM affiliate_commissions WHERE id = ?', original);
    t.app.events.emit(t.api.location, 'payment.refunded', { invoiceId: c.invoice_id, full: true }); await t.app.events.flush();
    expect(t.app.db.get('SELECT currency, amount_cents FROM affiliate_commissions WHERE reversal_of = ?', original)).toEqual({ currency: 'USD', amount_cents: -6000 });
    commission(a, 'EUR', 6000); commission(a, 'USD', 10000);
    const r = await generate(p); expect(r.data.created).toHaveLength(1); expect(r.data.created[0]).toMatchObject({ currency: 'EUR', amount_cents: 6000 });
    expect(r.data.skipped).toEqual([expect.objectContaining({ currency: 'USD', balance_cents: 4000 })]);
  });
});
