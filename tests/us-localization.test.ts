import { afterEach, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { createLocation } from '../server/modules/core.js';
import { composeEmail } from '../server/services/messaging.js';
import { renderEmailHtml, renderEmailText } from '../server/services/email-render.js';
import { TEMPLATES } from '../server/services/mk-gallery.js';
import { usGalleryTemplate } from '../server/services/us-templates.js';
import { MCP_ENGLISH } from '../server/services/mcp-en.js';
import { DEMO_MORE_EN } from '../server/services/demo-seed-more-en.js';
import { SITE_COPY_A_EN } from '../server/services/site-copy-a-en.js';
import { SITE_COPY_B_EN } from '../server/services/site-copy-b-en.js';
import { SITE_COPY_C_EN } from '../server/services/site-copy-c-en.js';
import { ERRORS_EN } from '../server/i18n/errors-en.js';
import { CATALOGS } from '../web/src/i18n/catalogs';
import { fmtMoney, setLocale, tr } from '../web/src/i18n';
import { currencyText, selectCurrencyLocation, setLocationCurrencies, updateLocationCurrency } from '../web/src/i18n/currency';
import { sumByCurrency } from '../web/src/format';

afterEach(async () => {
  setLocationCurrencies([]);
  selectCurrencyLocation('');
  await setLocale('de', { remember: false });
});

describe('US location and document currency', () => {
  it('changes defaults and UI labels on location switch and keeps explicit record currencies separate', async () => {
    await setLocale('en', { remember: false, also: ['invoices', 'workflows', 'pm'] });
    const invoice = tr('invoices');
    setLocationCurrencies([{ id: 'a', currency: 'USD' }, { id: 'b', currency: 'EUR' }]);
    selectCurrencyLocation('a');
    expect(fmtMoney(123456)).toBe('$1,234.56');
    expect(fmtMoney(123456, 'EUR')).toBe('€1,234.56');
    expect(invoice('Preis (€)')).toBe('Price ($)');
    expect(tr('workflows')('Währung (leer = EUR)')).toContain('USD');
    expect(tr('pm')('Stundensatz (€)')).toContain('$');
    expect(currencyText('§ 288 (5) BGB: €40')).toContain('€40');
    expect(sumByCurrency([{ v: 3 }, { currency: 'EUR', v: 8 }], r => r.v)).toEqual([['EUR', 8], ['USD', 3]]);
    selectCurrencyLocation('b');
    updateLocationCurrency('a', 'CAD');
    expect(fmtMoney(100)).toBe('€1.00');
    expect(invoice('Preis (€)')).toBe('Price (€)');
    selectCurrencyLocation('a');
    expect(fmtMoney(100)).toBe('CA$1.00');
  });

  it('provides only the resolved ISO code in the session and honors a different issuing location', async () => {
    const t = await startTestApp();
    try {
      await t.setup();
      const us = t.api.location;
      await t.api.put('/api/invoice-settings', { country: 'US', email_subject: 'Internal billing template' });
      const other = createLocation(t.app.db, 'Other');
      const { locations } = (await t.api.get('/api/me')).data;
      const current = locations.find((l: { id: string }) => l.id === us);
      expect(current.currency).toBe('USD');
      expect(Object.keys(current).sort()).toEqual(['currency', 'id', 'name', 'timezone']);
      expect(locations.find((l: { id: string }) => l.id === other.id).currency).toBe('EUR');
      expect((await t.api.get('/api/saas/overview')).data).toMatchObject({ currency: 'USD', mrr_cents: 0, by_currency: [] });
      expect((await t.api.get('/api/saas/overview', { 'x-location-id': other.id })).data.currency).toBe('EUR');
      expect((await t.api.post('/api/saas/plans', { name: 'Monthly', price_month: '12.50' })).data).toMatchObject({ currency: 'USD', price_month_cents: 1250 });
      expect((await t.api.post('/api/saas/plans', { name: 'Explicit', currency: 'CAD' })).data.currency).toBe('CAD');
      const workflow = (await t.api.get('/api/workflow-catalog', { 'x-pghl-lang': 'en' })).data;
      const fields = workflow.actions.find((a: { type: string }) => a.type === 'format_number').fields;
      expect(fields.find((f: { key: string }) => f.key === 'currency').default).toBe('USD');
      const products = await t.api.post('/api/products', { name: 'US product', price_cents: 1200 });
      expect(products.data.currency).toBe('USD');
      expect((await t.api.post('/api/products', { name: 'Imported product', price_cents: 1000, currency: 'CAD' })).data.currency).toBe('CAD');
    } finally {
      await t.close();
    }
  });
});

it('localizes the mailer footer without modifying custom text or adding a marketing link to a receipt', () => {
  const options = { english: true, company: 'Sample', body: 'Customer supplied €5', unsubUrl: 'https://example.test/u', prefsUrl: 'https://example.test/p' };
  const mail = composeEmail(options);
  for (const part of [mail.html, mail.text]) {
    expect(part).toContain('Customer supplied €5');
    expect(part).toContain('Unsubscribe');
    expect(part).toContain('Preferences');
    expect(part).not.toMatch(/Einstellungen|Abmelden/);
  }
  expect(composeEmail({ ...options, unsubscribe: false }).text).not.toContain('Unsubscribe');
  expect(composeEmail({ ...options, english: false }).text).toContain('Abmelden');
});

// Check values only. German keys, API enum values, proper names and user input are outside this guard.
it('keeps US catalogs, demo copy, MCP descriptions and all rendered starter emails free of locale leaks', async () => {
  const findings: string[] = [];
  function inspect(source: string, value: string, checkMoney = true) {
    const copy = value.replace(/https?:\/\/[^\s]+/g, '').replace(/\{\{?[^{}]+\}\}?/g, '').replace(/EÜR|Baden-Württemberg/g, '');
    const foreign = /[äöüß]|\b(?:abmelden|einstellungen|abbrechen|gespeichert|benutzer|rechnung|auswählen|fehler|erfolgreich|speichern|programme[s]?|behaviours?|organisations?|licences?|centres?|catalogues?|colours?|instalments?|enrolments?|customis(?:e|ed|ing|ation))\b/i;
    const match = foreign.exec(copy) ?? (checkMoney ? /€|\bEUR\b/.exec(copy) : null);
    if (match) findings.push(source + ' — ' + copy.slice(Math.max(0, match.index - 25), match.index + 50));
  }
  for (const [name, map] of Object.entries({ DEMO_MORE_EN, SITE_COPY_A_EN, SITE_COPY_B_EN, SITE_COPY_C_EN, ERRORS_EN })) {
    for (const v of Object.values(map)) inspect(name, v);
  }
  for (const [name, texts] of Object.entries(MCP_ENGLISH)) for (const v of texts) inspect(name, v);
  for (const template of TEMPLATES) {
    const us = usGalleryTemplate(template, 'USD');
    inspect(template.key, us.subject);
    inspect(template.key, renderEmailText(us.design));
    expect(renderEmailHtml(us.design)).toContain('<html lang="en"');
  }
  setLocationCurrencies([{ id: 'us', currency: 'USD' }]);
  selectCurrencyLocation('us');
  // These prices belong to the provider or the EUR ledger. A new label still has to pass the guard.
  const fixedCurrency = new Set([
    'accounting:Net (€)', 'accounting:Tax (€)', 'accounting:Gross (€)', 'accounting:Amount (€, gross)',
    'accounting:Net price (€)', 'accounting:Amount (€)', 'cloud:Cloud {label} (€ per month)',
    'cloud:{month} € per month · {year} € per year ({permonth} € per month)', 'cloud:Self-hosting guide (€0)',
  ]);
  for (const [ns, loader] of Object.entries(CATALOGS.en)) {
    const dict = (await loader!()).default;
    for (const v of Object.values(dict)) {
      for (const s of typeof v === 'string' ? [v] : Object.values(v)) {
        if (typeof s !== 'string') continue;
        const output = ns === 'accounting' || ns === 'cloud' ? s : currencyText(s);
        inspect(ns, output, !fixedCurrency.has(`${ns}:${s}`) && !/§|BFSG|BGB|SEPA/.test(s));
      }
    }
  }
  expect(findings).toEqual([]);
});
