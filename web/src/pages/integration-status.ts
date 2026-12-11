import type { TFn } from '../i18n';

/** Translate exact dynamic catalogue values while preserving provider names and other supplied values. */
export function translateIntegrationText(key: string, field: string, source: string, t: TFn): string {
  if (t.locale !== 'en') return source;
  if (key.startsWith('books_')) {
    if (field === 'name') {
      const match = source.match(/^(Lexware Office|sevDesk) \(Live-Sync\)$/);
      if (match) return `${match[1]} (live sync)`;
    }
    if (field === 'description') {
      const match = source.match(/^Festgeschriebene Rechnungen und Gutschriften automatisch übertragen \(Kontakt, Positionen, Steuersätze(, PDF)?\), Zahlungseingänge zurückholen\.$/);
      if (match) return `Automatically sync finalized invoices and credit notes (contacts, line items, tax rates${match[1] ? ', and PDF' : ''}) and sync payment receipts back.`;
    }
    if (field === 'credentials') {
      if (source === 'API-Schlüssel (Lexware Office Public API) unter Apps → Buchhaltung.') return 'Add the API key (Lexware Office Public API) under Apps → Accounting.';
      if (source === 'API-Token (sevDesk) unter Apps → Buchhaltung.') return 'Add the API token (sevDesk) under Apps → Accounting.';
    }
  }
  return t(source);
}

/** Translate known probe-generated details while preserving values supplied by integrations. */
export function translateIntegrationStatus(
  key: string,
  status: string,
  detail: string,
  t: TFn,
): string {
  if (t.locale !== 'en') return detail;

  let m: RegExpMatchArray | null;
  if ((m = detail.match(/^(\d+) von (\d+) Sub-Accounts eingerichtet(?:, (\d+) unvollständig)?$/))) {
    return `${m[1]} of ${m[2]} sub-accounts set up${m[3] ? `, ${m[3]} incomplete` : ''}`;
  }
  if ((m = detail.match(/^(\d+) (aktiver Auslöser|aktive Auslöser) über (.+)$/))) {
    return `${m[1]} active ${Number(m[1]) === 1 ? 'trigger' : 'triggers'} via ${m[3]}`;
  }
  if ((m = detail.match(/^Bereit – (.+) mit einem API-Schlüssel verbinden$/))) return `Ready — connect ${m[1]} with an API key`;
  if ((m = detail.match(/^(\d+) (aktives Abo|aktive Abos)(.*)$/))) {
    const count = `${m[1]} active ${Number(m[1]) === 1 ? 'subscription' : 'subscriptions'}`;
    const tail = m[3].replace(/, (\d+) deaktiviert/g, ', $1 disabled').replace(/, (\d+) Fehlzustellungen \(7 Tage\)/g, ', $1 failed deliveries (7 days)');
    return `${count}${tail}`;
  }
  if ((m = detail.match(/^(\d+) (Kalender|Workflow|Workflows|API-Schlüssel|Agentur-Schlüssel|IMAP-Postfach|IMAP-Postfächer|Rechnung|Rechnungen) verbunden(?: \((.+)\))?$/))) {
    const unit: Record<string, string> = { Kalender: 'calendar', Workflow: 'workflow', Workflows: 'workflows', 'API-Schlüssel': 'API keys', 'Agentur-Schlüssel': 'agency keys', 'IMAP-Postfach': 'IMAP mailbox', 'IMAP-Postfächer': 'IMAP mailboxes', Rechnung: 'invoice', Rechnungen: 'invoices' };
    return `${m[1]} ${unit[m[2]]}${m[3] ? ` connected (${m[3]})` : ' connected'}`;
  }
  if ((m = detail.match(/^(\d+) (API-Schlüssel|Agentur-Schlüssel)$/))) return `${m[1]} ${m[2] === 'API-Schlüssel' ? 'API keys' : 'agency keys'}`;
  if ((m = detail.match(/^Nummer(?: (.*))?$/))) return `Number${m[1] ? ` ${m[1]}` : ''}`;
  if ((m = detail.match(/^Fehlt: (.+)$/))) return `Missing: ${m[1]}`;
  if ((m = detail.match(/^Portal (.+?)( · importiert)?$/))) return `Portal ${m[1]}${m[2] ? ' · imported' : ''}`;
  if ((m = detail.match(/^OAuth-App: (.+)$/))) return `OAuth app: ${m[1]}`;
  if ((m = detail.match(/^Konto (.+)$/))) return `Account ${m[1]}`;
  if ((m = detail.match(/^Schlüssel (.+)$/))) return `Key ${m[1]}`;
  if ((m = detail.match(/^Server-Schlüssel$/))) return 'Server key';
  if ((m = detail.match(/^(.+) · (Live|Testmodus)$/))) return `${m[1]} · ${m[2] === 'Live' ? 'Live' : 'Test mode'}`;
  if ((m = detail.match(/^(.+) · App-Secret fehlt \(Webhooks\)$/))) return `${m[1]} · app secret missing (webhooks)`;
  if ((m = detail.match(/^(.+) bereit – noch kein Kalender verbunden$/))) return `${m[1]} ready — no calendar connected yet`;
  if ((m = detail.match(/^Fehler: (.+)$/))) return `Error: ${m[1]}`;
  if ((m = detail.match(/^(.+) unvollständig$/))) return `${m[1]} incomplete`;
  if ((m = detail.match(/^(.+) · Meldungen kommen an$/))) return `${m[1]} · delivery events received`;
  if ((m = detail.match(/^(.+) · noch keine Zustell-Meldung$/))) return `${m[1]} · no delivery events yet`;
  if ((m = detail.match(/^Standard: OpenAI (.+)$/))) return `Default: OpenAI ${m[1]}`;
  if ((m = detail.match(/^(.+) · eigener Schlüssel$/))) return `${m[1]} · own key`;
  if ((m = detail.match(/^(.+) · Agentur-Schlüssel$/))) return `${m[1]} · agency key`;
  if ((m = detail.match(/^(.+) · Server-Schlüssel$/))) return `${m[1]} · server key`;
  if ((m = detail.match(/^(.+) · verbunden$/))) return `${m[1]} · connected`;
  if ((m = detail.match(/^@(.+) · Webhook noch nicht gesetzt$/))) return `@${m[1]} · webhook not set yet`;
  if ((m = detail.match(/^(\d+) Anmeldungen, (\d+) mit Kontakt$/))) return `${m[1]} subscriptions, ${m[2]} linked to a contact`;
  if (key === 'stripe' && (m = detail.match(/^(.+) · Webhook-Secret fehlt$/))) return `${m[1]} · webhook secret missing`;
  if (key === 'email' && (m = detail.match(/^Versand über (.+)$/))) return `Sending via ${m[1]}`;
  if (key === 'anthropic' && (m = detail.match(/^(.+) · Assistent (an|aus)$/))) return `${m[1]} · assistant ${m[2] === 'an' ? 'on' : 'off'}`;
  if (key === 'books_lexware' || key === 'books_sevdesk') {
    if ((m = detail.match(/^(\d+) Beleg\(e\) mit Fehler$/))) return `${m[1]} failed document(s)`;
    if ((m = detail.match(/^Test fehlgeschlagen: (.+)$/))) return `Test failed: ${m[1]}`;
  }
  if (key === 'mailbox_sync' && (m = detail.match(/^(\d+) (Postfach|Postfächer)(?: verbunden)?(?: \((.+)\))?$/))) {
    return `${m[1]} ${Number(m[1]) === 1 ? 'mailbox' : 'mailboxes'}${m[2] === 'Postfächer' && !m[3] ? ' connected' : ''}${m[3] ? ` (${m[3]})` : ''}`;
  }
  if (key === 'nango' && (m = detail.match(/^(\d+) verbunden: (.+)$/))) return `${m[1]} connected: ${m[2]}`;
  if (key === 'nango' && (m = detail.match(/^(Nango Cloud|.+) · Schlüssel (.+)$/))) return `${m[1]} · key ${m[2]}`;
  if (key === 'composio' && (m = detail.match(/^(\d+) (App|Apps): (.+)$/))) return `${m[1]} ${Number(m[1]) === 1 ? 'app' : 'apps'}: ${m[3]}`;
  if (key === 'composio' && (m = detail.match(/^Agentur-Schlüssel (.+?)( \(Umgebung\))?$/))) return `Agency key ${m[1]}${m[2] ? ' (environment)' : ''}`;
  if (key === 'openshorts' && (m = detail.match(/^openshorts\.app · Tarif (.+)$/))) return `openshorts.app · plan ${m[1]}`;
  if (key === 'mcp_client' && (m = detail.match(/^(\d+) Server mit (\d+) Werkzeugen$/))) return `${m[1]} servers with ${m[2]} tools`;
  if (key === 'mcp_client' && (m = detail.match(/^(\d+) Server – noch kein Werkzeug freigegeben$/))) return `${m[1]} servers — no tools enabled yet`;
  if (key === 'mcp_client' && (m = detail.match(/^(\d+) Agentur-Server$/))) return `${m[1]} agency servers`;
  if (key === 'supabase' && (m = detail.match(/^Fehler: (.+)$/))) return `Error: ${m[1]}`;
  if (status === 'unavailable' && detail) return detail;
  return t(detail);
}
