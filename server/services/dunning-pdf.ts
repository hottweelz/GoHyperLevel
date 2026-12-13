import { money, deDate } from './creator-kit.js';
import { A4, Page, fitLine, latin, pdfOf, sizeToFit, textW } from './creator-pdf.js';
import { deYmd, invoiceDueYmd } from './invoice-model.js';

/**
 * The dunning letter as a PDF (A4): sender, recipient, subject, the claim in lines (invoice, fee, interest, flat fee, total),
 * the deadline and the bank details. Same facts as the e-mail, laid out for printing or forwarding.
 */

export interface LetterInput {
  title: string;
  /** Sender. */
  brand: { name: string; address?: string; email?: string; tax_id?: string; color?: string; iban?: string; bic?: string; bank?: string };
  recipient: { name: string; company?: string; address?: string; postal_code?: string; city?: string; country?: string };
  date: string;
  tz: string;
  reference: { number: string; issued_at: string; due_at: string };
  currency: string;
  amounts: { principal_cents: number; prior_fee_cents?: number; fee_cents: number; interest_cents: number; flat_fee_cents: number; total_cents: number; rate: number; days: number };
  levelLabel: string;
  deadline: string;
  /** Body text (already filled in). */
  body: string;
  invoiceUrl: string;
  smallBusiness?: boolean;
  english?: boolean;
}

export function dunningPdf(i: LetterInput): Buffer {
  return pdfOf([dunningPage(i)], { title: latin(`${i.levelLabel} ${i.reference.number}`) });
}

/** The laid-out letter (what `dunningPdf` writes). */
export function dunningPage(i: LetterInput): Page {
  const t = (de: string, en: string) => i.english ? en : de;
  const dateOf = (d: string) => i.english ? new Intl.DateTimeFormat('en-US', { timeZone: i.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d)) : deDate(d, i.tz);
  const fmt = (c: number) => i.english ? new Intl.NumberFormat('en-US', { style: 'currency', currency: i.currency }).format(c / 100) : money(c, i.currency);
  const color = /^#[0-9a-f]{6}$/i.test(i.brand.color ?? '') ? i.brand.color! : '#1e3a8a';
  const p = new Page();
  const L = 72;
  const R = A4.w - 72;
  const W = R - L;
  let y = 64;

  p.rect(0, 0, A4.w, 10, { fill: color });
  y += p.para(L, y - 2, latin(i.brand.name), W, 18, { bold: true, color, maxLines: 2 }) + 2;
  const sender = [i.brand.address, i.brand.email, i.brand.tax_id ? `${t('USt-ID/St.-Nr.', 'Tax ID')}: ${i.brand.tax_id}` : ''].filter(Boolean).join('  ·  ');
  if (sender) y += p.para(L, y, latin(sender), W, 10, { color: '#64748b' });

  // address field
  y = Math.max(y + 36, 170);
  const date = latin(dateOf(i.date));
  // The address ends before the date on the right: long lines get smaller, then wrap.
  const AW = W - textW(date, 11) - 24;
  const ret = fitLine(latin(`${i.brand.name}${i.brand.address ? ` · ${i.brand.address.replace(/\s*\n\s*/g, ', ')}` : ''}`), 8, AW, { min: 7 });
  p.text(L, y - 18, ret.text, ret.size, { color: '#94a3b8' });
  const addr = [i.recipient.company, i.recipient.name, i.recipient.address, [i.recipient.postal_code, i.recipient.city].filter(Boolean).join(' '), i.recipient.country].filter((x) => x && String(x).trim());
  for (const line of addr) {
    const size = sizeToFit(latin(String(line)), 12, AW, { min: 10 });
    if (size) {
      p.text(L, y, latin(String(line)), size);
      y += 17;
    } else y += p.para(L, y, latin(String(line)), AW, 10, { maxLines: 3 }) + 3;
  }
  p.text(R, 170, date, 11, { anchor: 'end', color: '#475569' });

  y = Math.max(y + 40, 300);
  p.text(L, y, latin(`${i.levelLabel} – ${t('Rechnung', 'Invoice')} ${i.reference.number}`), 17, { bold: true });
  y += 36;
  y += p.para(L, y, latin(i.body), W, 11.5, { gap: 18 });

  // the claim
  const row = (label: string, value: string, o: { bold?: boolean; line?: boolean } = {}) => {
    if (o.line) p.line(L, y - 4, R, y - 4, { stroke: '#334155', sw: 1 });
    p.text(L, y, latin(label), 11.5, { bold: o.bold });
    p.text(R, y, latin(value), 11.5, { bold: o.bold, anchor: 'end' });
    y += 22;
  };
  const a = i.amounts;
  row(`${t('Rechnung', 'Invoice')} ${i.reference.number} ${t('vom', 'dated')} ${dateOf(i.reference.issued_at)}, ${t('fällig am', 'due')} ${i.english ? invoiceDueYmd(i.reference.due_at, i.tz).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1') : deYmd(invoiceDueYmd(i.reference.due_at, i.tz))}`, fmt(a.principal_cents));
  if (a.prior_fee_cents) row(t('Mahngebühren früherer Schreiben', 'Fees from prior notices'), fmt(a.prior_fee_cents));
  if (a.fee_cents) row(`${t('Mahngebühr', 'Notice fee')} (${i.levelLabel})`, fmt(a.fee_cents));
  if (a.interest_cents) row(`${t('Verzugszinsen', 'Late interest')} ${i.english ? a.rate : String(a.rate).replace('.', ',')}% ${t('p. a. für', 'per year for')} ${a.days} ${t('Tage', 'days')}`, fmt(a.interest_cents));
  if (a.flat_fee_cents) row(t('Verzugspauschale gem. § 288 Abs. 5 BGB', 'Late payment fee under German Civil Code § 288(5)'), fmt(a.flat_fee_cents));
  row(t('Gesamtforderung', 'Total due'), fmt(a.total_cents), { bold: true, line: true });
  y += 8;
  y += p.para(L, y, latin(i.english ? `Please pay the amount by ${i.deadline}.` : `Bitte überweisen Sie den Betrag bis zum ${i.deadline}.`), W, 11.5, { bold: true, gap: 8 });
  if (i.brand.iban) {
    const bank = [`${t('Empfänger', 'Recipient')}: ${i.brand.name}`, `IBAN: ${i.brand.iban}${i.brand.bic ? `   BIC: ${i.brand.bic}` : ''}`, i.brand.bank ? `Bank: ${i.brand.bank}` : '', `${t('Verwendungszweck', 'Payment reference')}: ${i.reference.number}`].filter(Boolean);
    for (const line of bank) {
      p.text(L, y, latin(line), 11);
      y += 16;
    }
  }
  y += 10;
  if (i.invoiceUrl) y += p.para(L, y, latin(`${t('Rechnung online ansehen und bezahlen', 'View and pay invoice online')}: ${i.invoiceUrl}`), W, 10, { color: '#1d4ed8' });
  if (i.smallBusiness) y += p.para(L, y + 6, t('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', 'No VAT is charged under section 19 of the German VAT Act.'), W, 9, { color: '#64748b' });

  p.text(L, A4.h - 56, latin(i.brand.name), 9, { color: '#94a3b8' });
  return p;
}
