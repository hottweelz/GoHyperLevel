import type { DocSnapshot } from './einvoice-model.js';
import { TAX_MODES, UNITS, deAmount, deYmd, docTitle, paymentTermsText as germanPaymentTerms, skontoCents, skontoDeadline, type Skonto, type TaxMode } from './invoice-model.js';

type InvoiceDoc = Pick<DocSnapshot, 'kind' | 'inv_type' | 'credit_type' | 'currency' | 'tax_mode' | 'tax_note' | 'supply_from' | 'supply_to' | 'supply_auto' | 'issued_ymd'> & { locale?: string };

export const isEnglishInvoice = (doc: { locale?: string }): boolean => doc.locale === 'en-US';

/** The customer-facing document title. */
export function documentTitle(doc: Pick<InvoiceDoc, 'kind' | 'inv_type' | 'credit_type'> & { locale?: string }): string {
  if (!isEnglishInvoice(doc)) return docTitle(doc);
  if (doc.kind === 'estimate') return 'Quote';
  if (doc.kind === 'credit_note') return doc.credit_type === 'storno' ? 'Cancellation Invoice' : 'Credit Note';
  return doc.inv_type === 'partial' ? 'Partial Invoice' : doc.inv_type === 'final' ? 'Final Invoice' : 'Invoice';
}

/** Format an amount for the document locale. */
export function amount(cents: number, currency: string, locale?: string): string {
  if (locale !== 'en-US') return `${deAmount(cents)} ${currency === 'EUR' ? '€' : currency}`;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format((cents || 0) / 100);
  } catch {
    return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format((cents || 0) / 100)} ${currency}`.trim();
  }
}

/** Format an ISO date for the document locale. */
export function date(ymd: string | null | undefined, locale?: string): string {
  if (locale !== 'en-US') return deYmd(ymd);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  if (!m) return '';
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (date.getUTCFullYear() !== Number(m[1]) || date.getUTCMonth() !== Number(m[2]) - 1 || date.getUTCDate() !== Number(m[3])) return '';
  return new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export interface PaymentTermsInput {
  due_ymd?: string;
  skonto?: Skonto | null;
  issued_ymd: string;
  total_cents: number;
  currency?: string;
  locale?: string;
}

/** Payment terms shared by the PDF and HTML/email invoice renderers. */
export function paymentTerms(input: PaymentTermsInput): string {
  const locale = input.locale;
  if (locale !== 'en-US') return germanPaymentTerms(input);
  const parts: string[] = [];
  if (input.due_ymd) parts.push(`Payment is due by ${date(input.due_ymd, locale)}.`);
  if (input.skonto) {
    const cents = skontoCents(input.total_cents, input.skonto.percent);
    const deadline = date(skontoDeadline(input.issued_ymd, input.skonto.days), locale);
    parts.push(`Pay by ${deadline} (${input.skonto.days} days) to receive a ${input.skonto.percent}% early payment discount (${amount(cents, input.currency ?? 'EUR', locale)}).`);
  }
  return parts.join(' ');
}

const EN_TAX_NOTES: Partial<Record<TaxMode, string>> = {
  small_business: 'No VAT is charged under the small business scheme (§ 19 German VAT Act).',
  reverse_charge: 'Reverse charge: the recipient is liable for VAT under § 13b German VAT Act and Article 196 of the VAT Directive.',
  ig_supply: 'VAT-exempt intra-Community supply under § 4(1)(b) in conjunction with § 6a German VAT Act.',
  export: 'VAT-exempt export supply under § 4(1)(a) in conjunction with § 6 German VAT Act.',
  tax_free: 'VAT-exempt supply under § 4 no. … German VAT Act.',
};

/** Tax note for display. Custom notes are preserved because they may contain user-authored legal wording. */
export function taxNote(doc: Pick<InvoiceDoc, 'tax_mode' | 'tax_note'> & { locale?: string }): string {
  if (!isEnglishInvoice(doc)) return doc.tax_note;
  const mode = doc.tax_mode as TaxMode;
  const defaultNote = TAX_MODES[mode]?.note;
  if (doc.tax_note === defaultNote || !doc.tax_note) return EN_TAX_NOTES[mode] ?? doc.tax_note;
  return doc.tax_note;
}

/** Supply date or period for display. */
export function supplyDisplay(doc: Pick<InvoiceDoc, 'supply_from' | 'supply_to' | 'supply_auto' | 'issued_ymd'> & { locale?: string }): string {
  if (doc.supply_to) return `${date(doc.supply_from, doc.locale)} – ${date(doc.supply_to, doc.locale)}`;
  if (doc.supply_auto) return isEnglishInvoice(doc) ? 'Same as invoice date' : 'entspricht dem Rechnungsdatum';
  return date(doc.supply_from || doc.issued_ymd, doc.locale);
}

const EN_UNITS: Record<string, string> = { C62: 'pcs.', HUR: 'hours', DAY: 'days', WEE: 'weeks', MON: 'months', KGM: 'kg', MTR: 'm', MTK: 'm²', KMT: 'km', LTR: 'L', SET: 'sets', LS: 'flat rate' };

/** Unit label used for invoice line items. */
export function unitLabel(code: string, locale?: string): string {
  return locale === 'en-US' ? EN_UNITS[code] ?? '' : UNITS[code] ?? '';
}
