import { dataText } from '../i18n/data.js';
import { EMAIL_TEMPLATE_TEXTS } from '../i18n/data/templates-email.js';
import { STARTERS } from './email-starters.js';
import { GALLERY_A_EN } from './mk-gallery-a-en.js';
import { GALLERY_B_EN } from './mk-gallery-b-en.js';
import { GALLERY_C_EN } from './mk-gallery-c-en.js';
import type { EmailDesign } from './email-render.js';
import type { GalleryTemplate } from './mk-gallery-kit.js';

// Only apply these exact translations to freshly built, code-owned designs.
const COPY: Record<string, string> = {
  'Du erhältst diese E-Mail, weil du dich bei uns angemeldet hast.': 'You received this email because you signed up with us.', 'Abmelden': 'Unsubscribe',
  'Titelbild': 'Cover image', 'Das ist neu bei {{location.name}}': 'What is new at {{location.name}}', 'Hallo {{contact.first_name|du}},\n\nhier sind die wichtigsten Neuigkeiten der letzten Wochen – kurz und knapp.': 'Hi {{contact.first_name|there}},\n\nHere are the highlights from the past few weeks.', 'Beitrag 1': 'Article 1', 'Beitrag 2': 'Article 2', 'Beitrag eins': 'First article', 'Beitrag zwei': 'Second article', 'Zwei, drei Sätze zum Thema. [Weiterlesen](https://example.com)': 'A few sentences about the topic. [Read more](https://example.com)',
  '20 % auf alles': '20% off everything', 'Nur bis Sonntag – mit dem Code **HERBST20** im Warenkorb.': 'Through Sunday only: use code **HERBST20** at checkout.', 'Jetzt sparen': 'Save now', 'Hallo {{contact.first_name|du}},\n\nals Dankeschön für deine Treue bekommst du diese Woche 20 % auf unser gesamtes Angebot. Das Angebot gilt bis Sonntag, 23:59 Uhr.': 'Hi {{contact.first_name|there}},\n\nThank you for your loyalty! Take 20% off our entire selection this week. This offer ends Sunday at 11:59 p.m.', '✓ Versandkostenfrei': '✓ Free shipping', '✓ 30 Tage Rückgabe': '✓ 30-day returns', '✓ Persönliche Beratung': '✓ Personal assistance',
  'Event-Bild': 'Event image', 'Du bist eingeladen!': 'You are invited!', 'Hallo {{contact.first_name|du}},\n\nwir feiern – und du bist herzlich eingeladen. Freu dich auf gute Gespräche, Musik und Essen.': 'Hi {{contact.first_name|there}},\n\nWe are celebrating, and you are invited. Join us for conversation, music, and food.', 'Wann': 'When', 'Samstag, 12. Juli\n16:00 – 22:00 Uhr': 'Saturday, July 12\n4:00 – 10:00 p.m.', 'Wo': 'Where', '{{location.name}}\n{{location.address|Adresse folgt}}': '{{location.name}}\n{{location.address|Address to follow}}', 'Jetzt anmelden': 'Register now', 'Bitte gib uns bis zum 1. Juli Bescheid.': 'Please RSVP by July 1.',
  'Wie zufrieden warst du?': 'How was your experience?', 'Hallo {{contact.first_name|du}},\n\ndanke für dein Vertrauen! Deine ehrliche Bewertung hilft uns und anderen – sie dauert nur 30 Sekunden.': 'Hi {{contact.first_name|there}},\n\nThank you for choosing us! Your honest review helps us and others, and takes only 30 seconds.', 'Jetzt bewerten': 'Leave a review', 'Etwas lief nicht rund? Antworte einfach auf diese E-Mail – wir kümmern uns.': 'Did something go wrong? Reply to this email and we will help.',
  'Willkommen an Bord, {{contact.first_name|du}}!': 'Welcome aboard, {{contact.first_name|there}}!', 'Schön, dass du da bist. So geht es weiter:\n\n1. Profil vervollständigen\n2. Termin für das Kennenlerngespräch buchen\n3. Unseren Newsletter lesen – mit Tipps aus der Praxis': 'We are glad you are here. Here are your next steps:\n\n1. Complete your profile\n2. Book an introductory appointment\n3. Read our newsletter for practical tips', 'Termin buchen': 'Book an appointment', 'Fragen? Antworte einfach auf diese E-Mail.\n\nViele Grüße\n{{location.name}}': 'Questions? Reply to this email.\n\nBest,\n{{location.name}}', 'Hallo {{contact.first_name|du}},\n\nich wollte mich kurz persönlich melden …\n\nViele Grüße\n{{location.name}}': 'Hi {{contact.first_name|there}},\n\nI wanted to reach out personally …\n\nBest,\n{{location.name}}',
  'FAST GESCHAFFT': 'ALMOST THERE', 'Dein Warenkorb wartet': 'Your cart is waiting', 'Hallo {{contact.first_name|du}}, du warst gerade dabei, „{{event.product_name|dein Produkt}}“ zu bestellen. Mit einem Klick geht es dort weiter, wo du aufgehört hast.': 'Hi {{contact.first_name|there}}, you were ordering “{{event.product_name|your product}}.” Continue where you left off with one click.', 'Jetzt abschließen': 'Complete your order', 'Gut zu wissen': 'Good to know', '✓ Sichere Bezahlung\n✓ Sofort startklar nach dem Kauf\n✓ Bei Fragen helfen wir dir gern': '✓ Secure payment\n✓ Ready to start after purchase\n✓ We are happy to answer questions',
  'Noch unsicher?': 'Still deciding?', 'Hallo {{contact.first_name|du}}, vielleicht hast du dir noch eine Frage gestellt, bevor du bestellst. Hier sind die Antworten auf die häufigsten.': 'Hi {{contact.first_name|there}}, you may have questions before you order. Here are answers to the most common ones.', 'Passt das zu mir?': 'Is this right for me?', 'Ja, wenn du eine einfache Lösung suchst. Antworte uns kurz, wir beraten dich ehrlich.': 'Yes, if you are looking for a simple solution. Reply to this email for honest advice.', 'Was, wenn es nicht passt?': 'What if it is not right for me?', 'Du hast 14 Tage Zeit, es dir in Ruhe anzusehen. Ohne Wenn und Aber.': 'You have 14 days to try it, no strings attached.', 'Zurück zu meiner Bestellung': 'Return to my order', 'Das ist unsere letzte Erinnerung': 'This is our final reminder', 'Hallo {{contact.first_name|du}}, wir möchten dich nicht nerven. Deshalb ist das hier die letzte E-Mail zu „{{event.product_name|deiner Bestellung}}“.': 'Hi {{contact.first_name|there}}, we do not want to bother you. This is our last email about “{{event.product_name|your order}}.”', 'Doch noch bestellen': 'Complete my order', 'Wenn du kein Interesse mehr hast, musst du nichts tun. Wir wünschen dir alles Gute!': 'If you are no longer interested, there is nothing you need to do. We wish you all the best!',
};
const starterCopy: Record<string, [string, string, string]> = {
  newsletter: ['Newsletter', 'Cover image, introduction, two articles, and social links', 'News from {{location.name}}'],
  offer: ['Offer', 'Discount announcement with button and countdown text', '{{contact.first_name|Hello}}, 20% off through Sunday'],
  event: ['Event invitation', 'Invitation with date, location, and registration button', 'Invitation: our summer party on July 12'],
  review: ['Review request', 'A short request for a Google review', 'How was your experience at {{location.name}}?'],
  welcome: ['Welcome', 'Welcome new contacts with three next steps', 'Welcome to {{location.name}}, {{contact.first_name|we are glad you are here}}!'],
  letter: ['Simple letter', 'Text only, like a personal email', 'A quick question, {{contact.first_name|}}'],
};
const GALLERY_COPY: Readonly<Record<string, string>> = { ...GALLERY_A_EN, ...GALLERY_B_EN, ...GALLERY_C_EN, ...COPY, 'Dein Code': 'Your code', 'Wir haben dich vermisst': 'We have missed you' };
const UPPER_GALLERY = new Map(Object.keys(GALLERY_COPY).map((key) => [key.toUpperCase(), key]));
const UPPER_STARTER = new Map(Object.keys(COPY).map((key) => [key.toUpperCase(), key]));
function currencyMark(currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;
}
function translated(text: string, dictionary: Readonly<Record<string, string>>, currency: string): string {
  const value = dictionary[text];
  if (value !== undefined) return value.replaceAll('{{currencySymbol}}', currencyMark(currency));
  if (text.includes('\n')) return text.split('\n').map((line) => translated(line, dictionary, currency)).join('\n');
  const link = text.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (link) return `[${translated(link[1], dictionary, currency)}](${link[2]})`;
  const prefix = text.match(/^(\d+\s+|[✓☐•]\s+)(.+)$/);
  if (prefix) return prefix[1] + translated(prefix[2], dictionary, currency);
  if (text.startsWith('„') && text.endsWith('“')) return `“${translated(text.slice(1, -1), dictionary, currency)}”`;
  const uppercase = (dictionary === GALLERY_COPY ? UPPER_GALLERY : UPPER_STARTER).get(text);
  return uppercase && uppercase !== text ? translated(uppercase, dictionary, currency).toUpperCase() : text;
}
function translateBuiltDesign(design: EmailDesign, dictionary: Readonly<Record<string, string>> = COPY, currency = 'USD'): EmailDesign {
  design.settings.lang = 'en';
  design.settings.preheader = translated(design.settings.preheader, dictionary, currency);
  for (const section of design.sections) for (const column of section.columns) for (const block of column.blocks) {
    for (const key of ['text', 'label', 'alt', 'unsubscribeLabel', 'preferencesLabel']) if (typeof block.props[key] === 'string') block.props[key] = translated(block.props[key], dictionary, currency);
    // HTML blocks are generated by the built-in gallery helpers. Translate text nodes, never markup or attributes.
    if (block.type === 'html' && typeof block.props.html === 'string') block.props.html = block.props.html.replace(/>([^<>]+)(?=<)/g, (_: string, text: string) => { const result = translated(text, dictionary, currency); return `>${result === text ? text : result.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}`; });
  }
  return design;
}
export function usGalleryTemplate(t: GalleryTemplate, currency = 'USD') {
  const design = translateBuiltDesign(t.build(), GALLERY_COPY, currency);
  return { name: dataText(t.name, 'en', EMAIL_TEMPLATE_TEXTS), description: dataText(t.description, 'en', EMAIL_TEMPLATE_TEXTS), subject: translated(t.subject, GALLERY_COPY, currency), preheader: translated(t.preheader, GALLERY_COPY, currency), design };
}
export function usStarter(key: string) {
  const starter = STARTERS.find((s) => s.key === key); const copy = starterCopy[key];
  return starter && copy && { key, name: copy[0], description: copy[1], subject: copy[2], design: translateBuiltDesign(starter.build()) };
}
