import { expect, it } from 'vitest';
import { invoiceCurrency, invoiceLocale, isInvoiceCurrency } from '../server/services/invoice-preferences.js';
import { startTestApp } from './helpers.js';

it('uses seller country as the automatic invoice locale and currency', () => {
  const us = { settings: { invoices: { country: 'United States' } } };
  expect(invoiceLocale(us)).toBe('en-US');
  expect(invoiceCurrency(us)).toBe('USD');

  const de = { settings: { invoices: { country: 'DE' } } };
  expect(invoiceLocale(de)).toBe('de-DE');
  expect(invoiceCurrency(de)).toBe('EUR');
});

it('honors per-location overrides and validates currency codes', () => {
  const location = { settings: { invoices: { country: 'US', invoice_language: 'de-DE', default_currency: 'CAD' } } };
  expect(invoiceLocale(location)).toBe('de-DE');
  expect(invoiceCurrency(location)).toBe('CAD');
  expect(isInvoiceCurrency('USD')).toBe(true);
  expect(isInvoiceCurrency('XYZ')).toBe(false);
});

it('retains legacy defaults when no US location evidence exists', () => {
  const location = { settings: { invoices: {} } };
  expect(invoiceLocale(location)).toBe('de-DE');
  expect(invoiceCurrency(location)).toBe('EUR');
});

it('stores automatic settings without replacing the resolved US defaults', async () => {
  const t = await startTestApp();
  try {
    await t.setup();
    expect((await t.api.put('/api/invoice-settings', { country: 'US' })).status).toBe(200);
    const settings = (await t.api.get('/api/invoice-settings')).data.settings;
    expect(settings.invoice_language).toBe('');
    expect(settings.default_currency).toBe('');
    expect(settings.resolved_invoice_language).toBe('en-US');
    expect(settings.resolved_default_currency).toBe('USD');
    expect((await t.api.post('/api/invoices', { items: [{ name: 'Work', qty: 1, price_cents: 1000 }] })).data.currency).toBe('USD');
    expect((await t.api.put('/api/invoice-settings', { invoice_language: 'fr-FR' })).status).toBe(400);
    expect((await t.api.put('/api/invoice-settings', { default_currency: 'XYZ' })).status).toBe(400);
  } finally {
    await t.close();
  }
});
