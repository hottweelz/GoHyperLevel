/** Set before rendering a sub-account. An explicit record currency always takes precedence. */
const currencies = new Map<string, string>();
let active = '';

export function setLocationCurrencies(locations: { id: string; currency?: string }[]) {
  currencies.clear();
  for (const { id, currency } of locations) {
    if (currency && /^[A-Z]{3}$/.test(currency)) currencies.set(id, currency);
  }
}

export function selectCurrencyLocation(id: string) {
  active = id;
}

export function updateLocationCurrency(id: string, code: string) {
  if (id && /^[A-Z]{3}$/.test(code)) currencies.set(id, code);
}

export function locationCurrency(): string {
  return currencies.get(active) ?? 'EUR';
}

export function currencySymbol(code?: string | null): string {
  const currency = code && /^[a-z]{3}$/i.test(code) ? code.toUpperCase() : locationCurrency();
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).formatToParts(0)
    .find(part => part.type === 'currency')?.value ?? currency;
}

/** Only for built-in labels and illustrative amounts, before inserting any user values. */
export function currencyText(text: string): string {
  if (!text.includes('€') && !text.includes('EUR')) return text;
  const currency = locationCurrency();
  if (currency === 'EUR' || /\b(?:SEPA|BGB|BFSG|DATEV|IBAN|EPC)\b|§/.test(text)) return text;
  return text.replace(/\bEUR\b/g, currency).replaceAll('€', () => currencySymbol(currency));
}
