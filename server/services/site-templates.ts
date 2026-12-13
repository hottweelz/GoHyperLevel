import type { Block } from './site-blocks.js';
import { cleanSiteSettings } from './site-settings.js';
import { FUNNEL_TEMPLATES } from './site-templates-funnels.js';
import { SITE_TEMPLATES } from './site-templates-sites.js';
import type { FormKind, SiteTemplate } from './site-templates-kit.js';
import { SITE_COPY_A_EN } from './site-copy-a-en.js';
import { SITE_COPY_B_EN } from './site-copy-b-en.js';
import { SITE_COPY_C_EN } from './site-copy-c-en.js';

/**
 * Template gallery (pure): the list of templates, what the gallery shows about each, and how a template is turned into a site –
 * `settings` (design tokens, header, footer, menus) and blocks with the placeholders filled in (form, calendar, product, collections,
 * the site's name, dates for countdowns, links `page:<path>` → `page:<id>`).
 */

export const TEMPLATES: SiteTemplate[] = [...SITE_TEMPLATES, ...FUNNEL_TEMPLATES];
export const CATEGORIES = ['Dienstleistung', 'Handwerk & Lokal', 'Gesundheit', 'Immobilien', 'Verkauf & Kurse', 'Events & Webinare', 'Lead-Funnel', 'Persönlich'];
export const templateOf = (id: unknown) => TEMPLATES.find((t) => t.id === id);

// Localize only freshly built template data. IDs, URLs and other structural values stay unchanged.
const SITE_COPY: Readonly<Record<string, string>> = { ...SITE_COPY_A_EN, ...SITE_COPY_B_EN, ...SITE_COPY_C_EN, 'Häufige Fragen': 'Frequently asked questions', 'Danke': 'Thank you', 'Seiten': 'Pages', 'Kostenlose Ersteinschätzung': 'Free initial assessment', '{{firma}} – Gemeinsam mehr bewegen': '{{firma}} – Making a difference together', 'Wo findet das Event statt?': 'Where is the event?', 'Die genaue Adresse und Anreise stehen in deiner Ticket-E-Mail.': 'The address and directions are in your ticket email.', 'Kann ich mein Ticket übertragen?': 'Can I transfer my ticket?', 'Ja, bis 7 Tage vor dem Event kostenlos – schreib uns einfach.': 'Yes, free of charge until seven days before the event. Just contact us.', 'Gibt es eine Aufzeichnung?': 'Will there be a recording?', 'Ja, alle Teilnehmenden erhalten die Aufzeichnungen der Vorträge.': 'Yes, all attendees receive recordings of the talks.', 'Muster GmbH   ·   Beispiel AG   ·   Probe & Söhne   ·   Test Studio   ·   Demo Labs': 'Example Co.   ·   Sample Inc.   ·   Sample & Sons   ·   Test Studio   ·   Demo Labs' };
const UPPER_COPY = new Map(Object.keys(SITE_COPY).map((key) => [key.toUpperCase(), key]));
function localizedCopy(value: string, symbol: string): string {
  let translated = SITE_COPY[value];
  if (translated === undefined && value.startsWith('**') && value.endsWith('**')) {
    const inner = value.slice(2, -2);
    const key = UPPER_COPY.get(inner);
    if (key) translated = `**${SITE_COPY[key].toUpperCase()}**`;
    else if (SITE_COPY[inner]) translated = `**${SITE_COPY[inner]}**`;
  }
  if (translated === undefined && value.endsWith(' – {{firma}}')) {
    const start = value.slice(0, -' – {{firma}}'.length);
    if (SITE_COPY[start]) translated = `${SITE_COPY[start]} – {{firma}}`;
  }
  return (translated ?? value).replaceAll('{{currencySymbol}}', symbol);
}

/** English copy for a new built-in template; never called on stored pages or account content. */
export function englishTemplate(t: SiteTemplate, currency: string): SiteTemplate {
  const symbol = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((part) => part.type === 'currency')?.value ?? currency;
  const text = (v: string) => localizedCopy(v, symbol);
  const contentKeys = new Set(['text', 'text2', 'heading', 'subheading', 'title', 'quote', 'author', 'q', 'a', 'name', 'price', 'features', 'button_text', 'button2_text', 'label', 'value', 'placeholder']);
  const block = (v: any): any => {
    if (Array.isArray(v)) return v.map(block);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' && contentKeys.has(k) ? text(x) : block(x)]));
    return v;
  };
  return {
    ...t,
    header: t.header ? { ...t.header, cta_text: t.header.cta_text ? text(t.header.cta_text) : t.header.cta_text } : undefined,
    menu: t.menu?.map(([label, to]) => [text(label), to]),
    footer: t.footer ? { ...t.footer, text: t.footer.text ? text(t.footer.text) : t.footer.text, columns: t.footer.columns?.map((c) => ({ ...c, title: text(c.title), links: c.links.map(([label, to]) => [text(label), to]) })) } : undefined,
    collections: t.collections?.map((c) => ({ ...c, name: c.name ? text(c.name) : c.name, singular: c.singular ? text(c.singular) : c.singular })),
    pages: t.pages.map((p) => ['impressum', 'datenschutz', 'widerruf'].includes(p.slug) ? { ...p, blocks: [{ id: 'legal-language-warning', type: 'text', text: 'This page contains a German legal placeholder. Replace it with a reviewed notice appropriate for your business and location before publishing.' }, ...p.blocks] } : ({ ...p, name: text(p.name), seo: p.seo ? { ...p.seo, title: p.seo.title ? text(p.seo.title) : p.seo.title, description: p.seo.description ? text(p.seo.description) : p.seo.description } : undefined, layout: { ...p.layout, lang: 'en' }, blocks: block(p.blocks) })),
  };
}

export function templateMeta(t: SiteTemplate) {
  return {
    id: t.id,
    name: t.name,
    category: t.category,
    kind: t.kind,
    description: t.description,
    tags: t.tags,
    color: t.tokens.colors?.brand ?? '#2563eb',
    surface: t.tokens.colors?.surface ?? '#f3f4f6',
    pages: t.pages.map((p) => ({ name: p.name, slug: p.slug, legal: ['impressum', 'datenschutz', 'widerruf'].includes(p.slug) })),
    needs: t.needs,
    legal: t.legal,
    collections: (t.collections ?? []).map((c) => c.preset),
  };
}

export interface FormSpec {
  name: string;
  fields: Record<string, any>[];
  settings: Record<string, any>;
}
const consent = { id: 'f9', type: 'consent', label: 'Ich stimme der Verarbeitung meiner Daten gemäß Datenschutzerklärung zu.', name: 'consent', required: true };
/** Fields of the form the apply step creates when the account has none to use. */
export function formSpec(kind: FormKind | undefined, siteName: string, english = false): FormSpec {
  if (english) {
    const field = (id: string, type: string, label: string, name: string, required = false) => ({ id, type, label, name, required });
    const first = field('f1', 'text', 'First name', 'first_name', true);
    const email = field('f3', 'email', 'Email', 'email', true);
    const consentEn = field('f9', 'consent', 'I agree to the processing of my data as described in the privacy policy.', 'consent', true);
    if (kind === 'optin' || kind === 'registration') return { name: `${siteName} – Registration`, fields: [first, email, consentEn], settings: { submit_text: kind === 'optin' ? 'Get it free' : 'Register free', thank_you: kind === 'optin' ? 'Thank you! Check your inbox.' : 'Thank you! You will receive an email shortly.' } };
    if (kind === 'application') return { name: `${siteName} – Application`, fields: [first, field('f2', 'text', 'Last name', 'last_name', true), email, field('f4', 'phone', 'Phone', 'phone'), field('f5', 'textarea', 'What is your goal? What is on your mind?', 'message', true), consentEn], settings: { submit_text: 'Submit application', thank_you: 'Thank you for your application!' } };
    return { name: `${siteName} – Contact`, fields: [first, field('f2', 'text', 'Last name', 'last_name'), email, field('f4', 'phone', 'Phone', 'phone'), field('f5', 'textarea', 'Your message', 'message', true), consentEn], settings: { submit_text: 'Send message', thank_you: 'Thank you! We will be in touch soon.' } };
  }
  const field = (id: string, type: string, label: string, name: string, required = false, extra: Record<string, any> = {}) => ({ id, type, label, name, required, ...extra });
  switch (kind) {
    case 'optin':
      return { name: `${siteName} – Anmeldung`, fields: [field('f1', 'text', 'Vorname', 'first_name', true), field('f3', 'email', 'E-Mail', 'email', true), consent], settings: { submit_text: 'Jetzt kostenlos sichern', thank_you: 'Danke! Schau in dein Postfach.' } };
    case 'registration':
      return { name: `${siteName} – Anmeldung`, fields: [field('f1', 'text', 'Vorname', 'first_name', true), field('f3', 'email', 'E-Mail', 'email', true), consent], settings: { submit_text: 'Kostenlos anmelden', thank_you: 'Danke! Du bekommst gleich eine E-Mail.' } };
    case 'application':
      return { name: `${siteName} – Bewerbung`, fields: [field('f1', 'text', 'Vorname', 'first_name', true), field('f2', 'text', 'Nachname', 'last_name', true), field('f3', 'email', 'E-Mail', 'email', true), field('f4', 'phone', 'Telefon', 'phone'), field('f5', 'textarea', 'Was ist dein Ziel? Was beschäftigt dich gerade?', 'message', true), consent], settings: { submit_text: 'Bewerbung absenden', thank_you: 'Danke für deine Bewerbung!' } };
    default:
      return {
        name: `${siteName} – Kontakt`,
        fields: [field('f1', 'text', 'Vorname', 'first_name', true), field('f2', 'text', 'Nachname', 'last_name'), field('f3', 'email', 'E-Mail', 'email', true), field('f4', 'phone', 'Telefon', 'phone'), field('f5', 'textarea', 'Ihre Nachricht', 'message', true), consent],
        settings: { submit_text: 'Nachricht senden', thank_you: 'Danke! Wir melden uns in Kürze.' },
      };
  }
}

export interface Wiring {
  firma: string;
  form_id: string;
  calendar_slug: string;
  product_id: string;
  /** collection preset key → id of the collection created for the site */
  collections: Map<string, string>;
  /** page path → page id */
  pages: Map<string, string>;
  now: Date;
}

/** The site's `settings` from the template (tokens, header, footer, menus); menus point at pages by id. */
export function settingsOf(t: SiteTemplate, w: Pick<Wiring, 'firma' | 'pages'>): Record<string, any> {
  const link = (to: string) => (w.pages.has(to) ? `page:${w.pages.get(to)}` : to.startsWith('#') || to.startsWith('http') ? to : '#');
  const items = (list: [string, string][] = []) => list.map(([label, to]) => ({ label, url: link(to) }));
  const brand = t.tokens.colors?.brand;
  const patch: Record<string, any> = {
    tokens: t.tokens,
    site_name: w.firma,
    header: t.header ? { enabled: true, brand: w.firma, cta_text: t.header.cta_text ?? '', cta_url: t.header.cta_url ? link(t.header.cta_url) : '#', sticky: !!t.header.sticky, search: !!t.search || !!t.header.search, menu: 'main', lang_switch: false } : { enabled: false },
    footer: { enabled: true, text: (t.footer?.text ?? '© {{firma}}').replace('{{firma}}', w.firma), columns: (t.footer?.columns ?? []).map((c) => ({ title: c.title, links: items(c.links) })) },
    menus: t.menu ? { main: items(t.menu) } : {},
    search: { enabled: !!t.search },
  };
  const s = cleanSiteSettings(patch, {});
  if (brand) s.color = brand;
  return s;
}

const DAY = 864e5;
const at19 = (d: Date, days: number) => {
  const x = new Date(d.getTime() + days * DAY);
  x.setUTCHours(17, 0, 0, 0); // 19:00 in Germany (summer time)
  return x.toISOString();
};

/** Blocks of a page with all placeholders filled in (deep copy; the template itself is never touched). */
export function wireBlocks(blocks: Block[], w: Wiring): Block[] {
  const text = (s: string) =>
    s
      .replace(/\{\{firma\}\}/g, w.firma)
      .replace(/\{\{in7days\}\}/g, at19(w.now, 7))
      .replace(/\{\{in30days\}\}/g, at19(w.now, 30))
      .replace(/^page:([a-z0-9-]+)$/, (m, slug: string) => (w.pages.has(slug) ? `page:${w.pages.get(slug)}` : m));
  const walk = (v: any): any => {
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, any> = {};
      for (const [k, x] of Object.entries(v)) {
        if (k === 'form_id' && x === '') out[k] = w.form_id;
        else if (k === 'calendar_slug' && x === '') out[k] = w.calendar_slug;
        else if (k === 'product_id' && x === '') out[k] = w.product_id;
        else if (k === 'collection_id' && typeof x === 'string' && x.startsWith('preset:')) out[k] = w.collections.get(x.slice(7)) ?? '';
        else out[k] = walk(x);
      }
      return out;
    }
    return v;
  };
  return walk(blocks);
}
