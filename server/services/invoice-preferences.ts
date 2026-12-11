import type { LocationRow } from '../core/app.js';
import { countryCode } from './invoice-model.js';

export type InvoiceLocale = 'en-US' | 'de-DE';

type InvoiceLocation = Partial<LocationRow> & {
  settings?: Record<string, any>;
  country?: string;
  language?: string;
};

const invoiceSettings = (location: InvoiceLocation) => location.settings?.invoices ?? {};
const supportedCurrencies = new Set(Intl.supportedValuesOf('currency'));

export function isInvoiceCurrency(value: unknown): value is string {
  const currency = String(value ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) && supportedCurrencies.has(currency);
}

function localeOf(value: unknown): InvoiceLocale | undefined {
  const locale = String(value ?? '').trim().toLowerCase().replace('_', '-');
  if (locale === 'en' || locale.startsWith('en-us')) return 'en-US';
  if (locale === 'de' || locale.startsWith('de-')) return 'de-DE';
  return undefined;
}

/** Resolve invoice language from the per-location invoice setting, then location metadata. */
export function invoiceLocale(location: InvoiceLocation): InvoiceLocale {
  const s = invoiceSettings(location);
  const configured = localeOf(s.invoice_language);
  if (configured) return configured;
  const metadata = localeOf(location.language) ?? localeOf(location.settings?.language);
  if (metadata) return metadata;
  const country = countryCode(s.country || location.country);
  return country === 'US' ? 'en-US' : 'de-DE';
}

/** Resolve the new-invoice currency from a location override or its invoice locale/country. */
export function invoiceCurrency(location: InvoiceLocation): string {
  const s = invoiceSettings(location);
  const configured = String(s.default_currency ?? '').trim().toUpperCase();
  if (isInvoiceCurrency(configured)) return configured;
  return countryCode(s.country || location.country) === 'US' || invoiceLocale(location) === 'en-US' ? 'USD' : 'EUR';
}
