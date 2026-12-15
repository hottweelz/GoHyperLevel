import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureIssued, postInvoicePayment, syncInvoices } from '../server/services/acc-autopost.js';
import { getSettings, postEntry } from '../server/services/acc-ledger.js';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc: string;
const item = { name: 'Consulting', qty: 1, price_cents: 10000, tax_rate: 0 };
const flush = async () => {
  await t.app.events.flush();
  await t.app.services.accountingFlush();
};
async function issue(currency: string) {
  const draft = await t.api.post('/api/invoices', { currency, items: [item] });
  const r = await t.api.patch(`/api/invoices/${draft.data.id}`, { status: 'sent' });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect(r.data.currency).toBe(currency);
  await flush();
  return r.data;
}
const entries = (id: string) => t.app.db.all('SELECT * FROM acc_entries WHERE source_id = ? AND location_id = ? ORDER BY seq', id, loc);
const byKey = (key: string) => t.app.db.get('SELECT * FROM acc_entries WHERE source_key = ? AND location_id = ?', key, loc);
const auto = async (enabled: boolean) => {
  expect((await t.api.put('/api/accounting/settings', { autopost: { invoices: enabled } })).status).toBe(200);
  expect(getSettings(t.app, loc).autopost.invoices).toBe(enabled);
};

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  expect((await t.api.post('/api/accounting/setup', { standard: 'skr03' })).status).toBe(200);
}, 60_000);
afterAll(async () => { await t?.close(); });

describe('EUR-only ledger', () => {
  it('blocks a USD invoice on issue, explicit sync and direct automatic posting', async () => {
    const inv = await issue('USD');
    expect(entries(inv.id)).toEqual([]);
    expect(syncInvoices(t.app, loc, { invoiceId: inv.id }).posted).toBe(0);
    expect(ensureIssued(t.app, loc, inv, getSettings(t.app, loc))).toBeNull();
    expect(entries(inv.id)).toEqual([]);
  });

  it('leaves USD credits and payments in the invoice system only', async () => {
    const inv = await issue('USD');
    const credit = await t.api.post(`/api/invoices/${inv.id}/credit-note`, { items: [{ ...item, price_cents: 1000 }] });
    const sent = await t.api.patch(`/api/invoices/${credit.data.id}`, { status: 'sent' });
    expect(sent.data).toMatchObject({ currency: 'USD', kind: 'credit_note' });
    const payment = await t.api.post(`/api/invoices/${inv.id}/payments`, { amount_cents: 2000 });
    expect(payment.data.payment_id).toBeTruthy();
    await flush();
    await t.api.post('/api/accounting/autopost/run', {});
    expect(entries(credit.data.id)).toEqual([]);
    expect(entries(inv.id)).toEqual([]);
  });

  it.each(['payment', 'reversal', 'cancellation', 'refund'])('blocks USD %s even with historical ledger entries', async (action) => {
    // Model entries created before the guard. Do not edit a finalized invoice.
    await auto(false);
    const inv = await issue('USD');
    const issueKey = `invoice:${inv.id}:issue`;
    const legacy = (key: string, debit: string, credit: string, amount_cents: number) => postEntry(t.app, loc, {
      date: '2026-12-01', doc_ref: inv.number, text: 'Historical posting', source_id: inv.id, source_key: key,
      postings: [{ debit, credit, amount_cents, tax_code: 'none' }],
    });
    legacy(issueKey, '1400', '1200', 10000);
    let paymentId: string | undefined;
    if (action === 'reversal') {
      paymentId = (await t.api.post(`/api/invoices/${inv.id}/payments`, { amount_cents: 2000 })).data.payment_id;
      expect(paymentId).toBeTruthy();
      legacy(`invoice:${inv.id}:pay:${paymentId}`, '1200', '1400', 2000);
    }
    await auto(true);
    if (action === 'payment') expect(postInvoicePayment(t.app, loc, inv, { amount_cents: 500 })).toBeNull();
    if (action === 'reversal') expect((await t.api.post(`/api/invoices/${inv.id}/payments/${paymentId}/revert`, {})).status).toBe(200);
    if (action === 'cancellation') expect((await t.api.patch(`/api/invoices/${inv.id}`, { status: 'void' })).status).toBe(200);
    if (action === 'refund') t.app.events.emit(loc, 'payment.refunded', { invoiceId: inv.id, amount_cents: 2000 });
    await flush();
    syncInvoices(t.app, loc, { invoiceId: inv.id });
    if (paymentId) expect(byKey(`invoice:${inv.id}:pay:${paymentId}`)?.reversed_by).toBeNull();
    expect(byKey(issueKey)?.reversed_by).toBeNull();
    expect(entries(inv.id)).toHaveLength(paymentId ? 2 : 1);
  });

  it('rejects a foreign refund event on a EUR invoice', async () => {
    const inv = await issue('EUR');
    t.app.events.emit(loc, 'payment.refunded', { invoiceId: inv.id, currency: 'USD', amount_cents: 2000 });
    await flush();
    expect(byKey(`refund:${inv.id}:2000`)).toBeUndefined();
  });

  it('keeps EUR issue, credit, partial payment and reversal working', async () => {
    const inv = await issue('EUR');
    const credit = await t.api.post(`/api/invoices/${inv.id}/credit-note`, { items: [{ ...item, price_cents: 1000 }] });
    await t.api.patch(`/api/invoices/${credit.data.id}`, { status: 'sent' });
    const p = await t.api.post(`/api/invoices/${inv.id}/payments`, { amount_cents: 2000 });
    await flush();
    const paymentKey = `invoice:${inv.id}:pay:${p.data.payment_id}`;
    expect(byKey(`invoice:${inv.id}:issue`)?.currency).toBe('EUR');
    expect(byKey(`invoice:${credit.data.id}:issue`)?.currency).toBe('EUR');
    expect(byKey(paymentKey)?.currency).toBe('EUR');
    expect((await t.api.post(`/api/invoices/${inv.id}/payments/${p.data.payment_id}/revert`, {})).status).toBe(200);
    await flush();
    expect(byKey(paymentKey)?.reversed_by).toBeTruthy();
  });

  it('does not let unsupported invoices consume a limited catch-up batch', async () => {
    await auto(false);
    const usd = await issue('USD');
    const eur = await issue('EUR');
    await auto(true);
    syncInvoices(t.app, loc, { limit: 1 });
    expect(byKey(`invoice:${eur.id}:issue`)?.currency).toBe('EUR');
    expect(byKey(`invoice:${usd.id}:issue`)).toBeUndefined();
  });

  it.each([['USD', 'EUR'], ['EUR', 'USD']])('rejects a %s invoice matched to a %s bank line before writing', async (currency, bankCurrency) => {
    const inv = await issue(currency);
    const content = `Buchungstag;Verwendungszweck;Betrag;Waehrung\n10.12.2026;${inv.number};100,00;${bankCurrency}\n`;
    const imp = await t.api.post('/api/accounting/bank/import', { name: 'bank.csv', content });
    expect(imp.data.added, JSON.stringify(imp.data)).toBe(1);
    const txn = t.app.db.get('SELECT * FROM acc_bank_txns WHERE import_id = ?', imp.data.import_id)!;
    const result = await t.api.post(`/api/accounting/bank/txns/${txn.id}/confirm`, { kind: 'invoice', id: inv.id });
    expect(result.status).toBe(400);
    expect(txn.status).toBe('open');
    expect(byKey(`bank:${txn.id}`)).toBeUndefined();
    expect(t.app.db.get('SELECT status FROM invoices WHERE id = ?', inv.id)?.status).toBe('sent');
  });

  it.each(['book', 'confirm'])('blocks a USD bank debit on %s without changing the receipt or bank line', async (route) => {
    const content = `Buchungstag;Verwendungszweck;Betrag;Waehrung\n10.12.2026;Office-${route};-59,50;USD\n`;
    const imp = await t.api.post('/api/accounting/bank/import', { name: 'bank.csv', content });
    const txn = t.app.db.get('SELECT * FROM acc_bank_txns WHERE import_id = ?', imp.data.import_id)!;
    expect(txn.currency).toBe('USD');
    let receiptId: string | undefined;
    if (route === 'confirm') {
      const data = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      receiptId = (await t.api.post('/api/accounting/receipts', { name: 'office.png', data })).data.receipt.id;
      await t.api.patch(`/api/accounting/receipts/${receiptId}`, { supplier: 'Office', invoice_no: 'Office-confirm', invoice_date: '2026-12-01', gross_cents: 5950, vat_rate: 19 });
      expect((await t.api.post(`/api/accounting/receipts/${receiptId}/book`, { account: '4930', payment: 'open' })).status).toBe(200);
    }
    const result = await t.api.post(`/api/accounting/bank/txns/${txn.id}/${route}`, receiptId ? { kind: 'receipt', id: receiptId } : { account: '4930' });
    expect(result.status).toBe(400);
    expect(byKey(`bank:${txn.id}`)).toBeUndefined();
    expect(t.app.db.get('SELECT * FROM acc_bank_txns WHERE id = ?', txn.id)).toEqual(txn);
    if (receiptId) expect(t.app.db.get('SELECT payment_entry_id, bank_txn_id FROM acc_receipts WHERE id = ?', receiptId)).toEqual({ payment_entry_id: null, bank_txn_id: null });
  });

  it('refuses an explicit non-EUR ledger entry', () => {
    expect(() => postEntry(t.app, loc, {
      date: '2026-12-01', text: 'USD test', currency: 'USD',
      postings: [{ debit: '1200', credit: '1400', amount_cents: 100, tax_code: 'none' }],
    })).toThrow(/EUR/);
  });
});
