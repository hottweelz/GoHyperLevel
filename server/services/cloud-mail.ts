import { escapeHtml } from '../core/template.js';

/**
 * System mails of the hosted service (German, short, one action each). `composeMail` returns subject, plain text
 * and a plain HTML version; the module sends them through the operator's mail sub-account.
 */

export type MailKind =
  | 'verify'
  | 'account_exists'
  | 'welcome'
  | 'invite'
  | 'trial_ending'
  | 'trial_expired'
  | 'payment_failed'
  | 'payment_reminder'
  | 'read_only'
  | 'deletion_scheduled'
  | 'self_delete'
  | 'deleted'
  | 'subscribed'
  | 'cancel_scheduled'
  | 'canceled'
  | 'plan_changed'
  /** A free-form notice (abuse decisions, statements of reasons): `subject`, `lines`, optional `button` + `link`. */
  | 'notice';

export interface MailVars {
  brand: string;
  name?: string;
  company?: string;
  link?: string;
  support?: string;
  [k: string]: string | number | string[] | undefined;
}

interface Spec {
  subject: string;
  lines: string[];
  button?: string;
}

const v = (x: unknown) => String(x ?? '');

const SPECS: Record<MailKind, (m: MailVars) => Spec> = {
  verify: (m) => ({
    subject: `Bitte bestätige deine E-Mail-Adresse – ${m.brand}`,
    lines: [`Hallo ${v(m.name) || 'und willkommen'},`, `du hast bei ${m.brand} ein Konto für „${v(m.company)}“ angefragt. Mit einem Klick bestätigst du deine E-Mail-Adresse – danach geht es direkt weiter.`, 'Der Link ist 24 Stunden gültig. Wenn du das nicht warst, ignoriere diese Nachricht einfach.'],
    button: 'E-Mail bestätigen',
  }),
  account_exists: (m) => ({
    subject: `Du hast schon ein Konto bei ${m.brand}`,
    lines: ['Hallo,', `für diese E-Mail-Adresse gibt es bei ${m.brand} bereits ein Konto. Melde dich einfach an – falls du dein Passwort vergessen hast, kannst du es auf der Anmeldeseite zurücksetzen lassen.`, 'Wenn du dich gar nicht angemeldet hast, kannst du diese Nachricht ignorieren.'],
    button: 'Zur Anmeldung',
  }),
  welcome: (m) => ({
    subject: `Willkommen bei ${m.brand} – dein Konto ist bereit`,
    lines: [
      `Hallo ${v(m.name) || ''}`.trim() + ',',
      `dein Konto „${v(m.company)}“ ist startklar (Tarif ${v(m.plan)}${m.trial_end ? `, Testphase bis ${v(m.trial_end)}` : ''}).`,
      'So kommst du am schnellsten ans Ziel:',
      ...((m.checklist as string[] | undefined) ?? []).map((x) => `• ${x}`),
      m.support ? `Fragen? Schreib uns: ${v(m.support)}` : '',
    ].filter(Boolean),
    button: 'Konto öffnen',
  }),
  invite: (m) => ({
    subject: `${v(m.inviter) || 'Dein Team'} hat dich zu ${v(m.company)} eingeladen`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `${v(m.inviter) || 'Dein Team'} hat dich zu „${v(m.company)}“ bei ${m.brand} eingeladen. Lege dein Passwort fest und leg los.`, 'Der Link ist 7 Tage gültig und nur einmal nutzbar.'],
    button: 'Passwort festlegen',
  }),
  trial_ending: (m) => ({
    subject: `Deine Testphase endet in ${v(m.days)} Tagen`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `deine Testphase bei ${m.brand} endet am ${v(m.trial_end)}. ${m.card ? 'Danach läuft dein Abo automatisch weiter.' : 'Um ohne Unterbrechung weiterzuarbeiten, wähle jetzt Tarif und Zahlungsart – sonst wird dein Konto danach schreibgeschützt.'}`, 'Du kannst jederzeit kündigen und alle Daten exportieren.'],
    button: 'Abo ansehen',
  }),
  trial_expired: (m) => ({
    subject: `Deine Testphase ist abgelaufen – dein Konto ist jetzt schreibgeschützt`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', 'deine Testphase ist vorbei. Alle deine Daten sind noch da und lesbar; Änderungen sind gesperrt, bis du ein Abo abschließt.', `Du kannst deine Daten jederzeit exportieren. Ohne Abo bieten wir den Export nach ${v(m.retention_days)} Tagen noch einmal an und löschen das Konto danach.`],
    button: 'Abo abschließen',
  }),
  payment_failed: (m) => ({
    subject: 'Zahlung fehlgeschlagen – bitte Zahlungsmethode prüfen',
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `die letzte Zahlung für ${m.brand} ist fehlgeschlagen. Bitte aktualisiere deine Zahlungsmethode${m.grace_until ? ` bis ${v(m.grace_until)}` : ''} – sonst wird dein Konto danach schreibgeschützt (Daten bleiben lesbar und exportierbar).`],
    button: 'Zahlung aktualisieren',
  }),
  payment_reminder: (m) => ({
    subject: m.last ? 'Letzte Erinnerung: Zahlung offen' : 'Erinnerung: Zahlung offen',
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `deine Zahlung ist noch offen. ${m.grace_until ? `Bis ${v(m.grace_until)} bleibt alles wie gewohnt, danach wird dein Konto schreibgeschützt.` : ''}`],
    button: 'Zahlung aktualisieren',
  }),
  read_only: (m) => ({
    subject: 'Dein Konto ist jetzt schreibgeschützt',
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `${v(m.reason) || 'Dein Konto ist schreibgeschützt.'} Alles bleibt lesbar, du kannst deine Daten exportieren. Mit der offenen Zahlung bzw. einem neuen Abo ist sofort wieder alles freigeschaltet.`],
    button: 'Konto öffnen',
  }),
  deletion_scheduled: (m) => ({
    subject: `Dein Konto wird am ${v(m.delete_at)} gelöscht`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `dein Konto „${v(m.company)}“ ist seit längerem schreibgeschützt. Wir löschen es am ${v(m.delete_at)} endgültig (Datenschutz: wir behalten Daten nicht länger als nötig).`, 'Du kannst vorher alle Daten als ZIP exportieren (JSON und CSV). Mit einem neuen Abo bleibt dein Konto erhalten.'],
    button: 'Daten exportieren',
  }),
  self_delete: (m) => ({
    subject: `Dein Konto wird am ${v(m.delete_at)} gelöscht`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `du hast die Löschung von „${v(m.company)}“ angefordert. Das Konto ist ab sofort schreibgeschützt und wird am ${v(m.delete_at)} endgültig gelöscht. Das Abo wurde beendet.`, 'Bis dahin kannst du alle Daten exportieren oder die Löschung zurücknehmen.'],
    button: 'Löschung verwalten',
  }),
  deleted: (m) => ({
    subject: 'Dein Konto wurde gelöscht',
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `wie angekündigt haben wir „${v(m.company)}“ und alle zugehörigen Daten gelöscht. Danke, dass du ${m.brand} ausprobiert hast.`],
  }),
  subscribed: (m) => ({
    subject: `Danke – dein Abo ${v(m.plan)} läuft`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `dein Abo „${v(m.plan)}“ ist aktiv. Rechnungen findest du jederzeit unter Einstellungen → Cloud-Konto.`],
    button: 'Konto öffnen',
  }),
  cancel_scheduled: (m) => ({
    subject: 'Deine Kündigung ist eingegangen',
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `dein Abo endet am ${v(m.end)}. Bis dahin läuft alles wie gewohnt. Du kannst die Kündigung jederzeit zurücknehmen und deine Daten exportieren.`],
    button: 'Cloud-Konto öffnen',
  }),
  canceled: (m) => ({
    subject: 'Dein Abo ist beendet',
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `dein Abo ist beendet. Das Konto ist schreibgeschützt; deine Daten kannst du noch exportieren. Du kannst jederzeit ein neues Abo abschließen.`],
    button: 'Konto öffnen',
  }),
  notice: (m) => ({
    subject: v(m.subject),
    lines: ((m.lines as string[] | undefined) ?? []).filter(Boolean),
    button: m.button ? v(m.button) : undefined,
  }),
  plan_changed: (m) => ({
    subject: `Dein Tarif: ${v(m.plan)}`,
    lines: [`Hallo ${v(m.name) || ''}`.trim() + ',', `dein Tarif wurde auf „${v(m.plan)}“ umgestellt. Die Differenz wird anteilig verrechnet.`],
    button: 'Cloud-Konto öffnen',
  }),
};

const EN_SPECS: Record<MailKind, (m: MailVars) => Spec> = {
  verify: (m) => ({ subject: `Confirm your email address – ${m.brand}`, lines: [`Hello ${v(m.name) || 'and welcome'},`, `You requested an account for “${v(m.company)}” with ${m.brand}. Confirm your email address to continue.`, 'This link is valid for 24 hours. If you did not request it, ignore this message.'], button: 'Confirm email' }),
  account_exists: (m) => ({ subject: `You already have an account with ${m.brand}`, lines: ['Hello,', `An account with ${m.brand} already exists for this email address. Sign in, or reset your password on the sign-in page.`, 'If you did not sign up, you can ignore this message.'], button: 'Sign in' }),
  welcome: (m) => ({ subject: `Welcome to ${m.brand} – your account is ready`, lines: [`Hello ${v(m.name)}`.trim() + ',', `Your account “${v(m.company)}” is ready (plan ${v(m.plan)}${m.trial_end ? `, trial until ${v(m.trial_end)}` : ''}).`, 'Get started:', ...((m.checklist as string[] | undefined) ?? []).map((x) => `• ${x}`), m.support ? `Questions? Contact us: ${v(m.support)}` : ''].filter(Boolean), button: 'Open account' }),
  invite: (m) => ({ subject: `${v(m.inviter) || 'Your team'} invited you to ${v(m.company)}`, lines: [`Hello ${v(m.name)}`.trim() + ',', `${v(m.inviter) || 'Your team'} invited you to “${v(m.company)}” on ${m.brand}. Set your password to get started.`, 'This link is valid for 7 days and can be used once.'], button: 'Set password' }),
  trial_ending: (m) => ({ subject: `Your trial ends in ${v(m.days)} days`, lines: [`Hello ${v(m.name)}`.trim() + ',', `Your ${m.brand} trial ends on ${v(m.trial_end)}. ${m.card ? 'Your subscription will continue automatically.' : 'Choose a plan and payment method to continue without interruption. Otherwise, your account will become read-only.'}`, 'You can cancel and export your data at any time.'], button: 'View subscription' }),
  trial_expired: (m) => ({ subject: 'Your trial has ended – your account is now read-only', lines: [`Hello ${v(m.name)}`.trim() + ',', 'Your trial has ended. Your data remains available to read, but changes are locked until you subscribe.', `You can export your data at any time. Without a subscription, we will offer another export after ${v(m.retention_days)} days and then delete the account.`], button: 'Subscribe' }),
  payment_failed: (m) => ({ subject: 'Payment failed – please check your payment method', lines: [`Hello ${v(m.name)}`.trim() + ',', `Your last payment to ${m.brand} failed. Update your payment method${m.grace_until ? ` by ${v(m.grace_until)}` : ''}. Otherwise, your account will become read-only; your data will remain available to read and export.`], button: 'Update payment' }),
  payment_reminder: (m) => ({ subject: m.last ? 'Final reminder: payment due' : 'Reminder: payment due', lines: [`Hello ${v(m.name)}`.trim() + ',', `Your payment is still due. ${m.grace_until ? `Your account will remain unchanged until ${v(m.grace_until)}, then become read-only.` : ''}`], button: 'Update payment' }),
  read_only: (m) => ({ subject: 'Your account is now read-only', lines: [`Hello ${v(m.name)}`.trim() + ',', `${v(m.reason) || 'Your account is read-only.'} You can still read and export your data. Paying the balance or starting a new subscription restores access.`], button: 'Open account' }),
  deletion_scheduled: (m) => ({ subject: `Your account will be deleted on ${v(m.delete_at)}`, lines: [`Hello ${v(m.name)}`.trim() + ',', `Your account “${v(m.company)}” has been read-only for some time. It will be permanently deleted on ${v(m.delete_at)}.`, 'You can export all data as a ZIP file (JSON and CSV) before then. A new subscription will keep your account.'], button: 'Export data' }),
  self_delete: (m) => ({ subject: `Your account will be deleted on ${v(m.delete_at)}`, lines: [`Hello ${v(m.name)}`.trim() + ',', `You requested deletion of “${v(m.company)}”. The account is now read-only and will be permanently deleted on ${v(m.delete_at)}. The subscription has ended.`, 'Until then, you can export your data or cancel the deletion.'], button: 'Manage deletion' }),
  deleted: (m) => ({ subject: 'Your account has been deleted', lines: [`Hello ${v(m.name)}`.trim() + ',', `As announced, we deleted “${v(m.company)}” and its data. Thank you for trying ${m.brand}.`] }),
  subscribed: (m) => ({ subject: `Thank you – your ${v(m.plan)} subscription is active`, lines: [`Hello ${v(m.name)}`.trim() + ',', `Your “${v(m.plan)}” subscription is active. Find your invoices under Settings → Cloud Account.`], button: 'Open account' }),
  cancel_scheduled: (m) => ({ subject: 'Your cancellation has been received', lines: [`Hello ${v(m.name)}`.trim() + ',', `Your subscription ends on ${v(m.end)}. Until then, it continues as usual. You can reverse the cancellation and export your data at any time.`], button: 'Open cloud account' }),
  canceled: (m) => ({ subject: 'Your subscription has ended', lines: [`Hello ${v(m.name)}`.trim() + ',', 'Your subscription has ended. Your account is read-only, but you can still export your data. You can start a new subscription at any time.'], button: 'Open account' }),
  plan_changed: (m) => ({ subject: `Your plan: ${v(m.plan)}`, lines: [`Hello ${v(m.name)}`.trim() + ',', `Your plan has changed to “${v(m.plan)}”. The difference will be prorated.`], button: 'Open cloud account' }),
  notice: SPECS.notice,
};

export function composeMail(kind: MailKind, vars: MailVars): { subject: string; text: string; html: string } {
  const en = vars.locale === 'en-US';
  const spec = (en ? EN_SPECS : SPECS)[kind](vars);
  const sign = `${en ? 'Best regards' : 'Viele Grüße'}\n${vars.brand}`;
  const text = [...spec.lines, spec.button && vars.link ? `${spec.button}: ${vars.link}` : '', vars.support && kind !== 'welcome' ? `${en ? 'Questions?' : 'Fragen?'} ${vars.support}` : '', sign].filter(Boolean).join('\n\n');
  const body = spec.lines.map((l) => `<p style="margin:0 0 14px">${escapeHtml(l).replace(/\n/g, '<br>')}</p>`).join('');
  const button = spec.button && vars.link ? `<p style="margin:22px 0"><a href="${escapeHtml(vars.link)}" style="background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:9px;font-weight:600;display:inline-block">${escapeHtml(spec.button)}</a></p><p style="margin:0 0 14px;color:#6b7280;font-size:13px">${en ? 'If the button does not work:' : 'Falls der Knopf nicht geht:'} ${escapeHtml(vars.link)}</p>` : '';
  const foot = `<p style="margin:22px 0 0;color:#6b7280;font-size:13px">${vars.support && kind !== 'welcome' ? `${en ? 'Questions?' : 'Fragen?'} ${escapeHtml(v(vars.support))}<br>` : ''}${en ? 'Best regards' : 'Viele Grüße'}<br>${escapeHtml(vars.brand)}</p>`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2937;max-width:560px;margin:0 auto;padding:24px">${body}${button}${foot}</body></html>`;
  return { subject: spec.subject, text, html };
}
