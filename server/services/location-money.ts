import type { App } from '../core/app.js';
import { invoiceCurrency, invoiceLocale } from './invoice-preferences.js';

/** New amounts use the issuing location. Never relabel an existing transaction. */
export function locationCurrency(app: App, locationId: string): string {
  return invoiceCurrency(app.location(locationId) ?? {});
}

export function locationEnglish(app: App, locationId: string): boolean {
  return invoiceLocale(app.location(locationId) ?? {}) === 'en-US';
}

export function locationMoney(app: App, locationId: string, cents: number, code?: string | null, maximumFractionDigits?: number): string {
  const location = app.location(locationId) ?? {};
  const currency = code && /^[a-z]{3}$/i.test(code) ? code.toUpperCase() : invoiceCurrency(location);
  return new Intl.NumberFormat(invoiceLocale(location), { style: 'currency', currency, maximumFractionDigits }).format(cents / 100);
}
