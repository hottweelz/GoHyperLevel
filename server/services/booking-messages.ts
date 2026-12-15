import type { App } from '../core/app.js';
import { parseJson } from '../core/db.js';
import { sliceTimer } from '../core/perf.js';
import { render } from '../core/template.js';
import { contactVars, getContact } from './contacts.js';
import { AcceptedDeliveryError, sendToContact } from './messaging.js';
import { DEFAULT_FOLLOWUP, DEFAULT_NOSHOW, DEFAULT_SMS_REMINDER, type AfterMessage, type Reminder } from './booking-rules.js';
import { locationEnglish } from './location-money.js';
import { EN_SETTINGS, DEFAULT_SETTINGS, apptVars, type CalendarRow } from '../modules/calendars.js';

/**
 * Sends what the calendars promise around an appointment: several reminders (e-mail and/or SMS), the follow-up after it
 * and the message for no-shows. Durable per-channel claims prevent concurrent or repeated successful sends.
 * `reminders_sent` remains the compatibility marker for completed messages; claims are scoped to the appointment start.
 */

const HOUR = 3600_000;
type Sent = Record<string, string>;

/** Is an SMS provider set up for the sub-account (not just "log")? */
export function smsReady(app: App, locationId: string): boolean {
  const p = app.location(locationId)?.settings?.sms?.provider;
  return typeof p === 'string' && !!p && p !== 'log';
}

const sentOf = (a: { reminders_sent?: string }): Sent => {
  try {
    const v = JSON.parse(a.reminders_sent || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};
/** Notes one message for the appointment's start time – on top of what is stored now (another job may have noted one meanwhile). */
const mark = (app: App, a: { id: string; start_at: string }, key: string) => {
  const sent = sentOf(app.db.get<{ reminders_sent: string }>('SELECT reminders_sent FROM appointments WHERE id = ?', a.id) ?? {});
  sent[key] = a.start_at;
  app.db.run('UPDATE appointments SET reminders_sent = ? WHERE id = ? AND start_at = ?', JSON.stringify(sent), a.id, a.start_at);
};
/**
 * The appointment as it is now: the runs below read their list first and then send one message after the other, and meanwhile an
 * appointment may have been cancelled, moved or marked – an old copy would remind of a cancelled appointment or its old time.
 */
const current = (app: App, id: string) => app.db.get<any>('SELECT * FROM appointments WHERE id = ?', id);
const calOf = (app: App, id: string) => parseJson(app.db.get<CalendarRow>('SELECT * FROM calendars WHERE id = ?', id), ['availability', 'settings']);

interface Template {
  email: boolean;
  sms: boolean;
  subject: string;
  body: string;
  sms_body: string;
}

type Delivery = { status: string; attempts: number; retry_at: string | null };
const TERMINAL = new Set(['sent', 'logged', 'skipped', 'abandoned']);

/** Inspect at most 100 unresolved outcomes without exposing message bodies or provider responses. Never replay an ambiguous send. */
export function bookingDeliveryIssues(app: App, locationId: string) {
  return app.db.all(`SELECT d.appointment_id, d.start_at, d.message_key, d.channel, d.status, d.attempts, d.attempted_at, d.retry_at, d.reason
    FROM booking_deliveries d JOIN appointments a ON a.id = d.appointment_id
    WHERE a.location_id = ? AND (d.status IN ('sending', 'failed', 'abandoned') OR d.reason = 'local_recording') ORDER BY d.attempted_at LIMIT 100`, locationId);
}

async function deliver(app: App, a: any, cal: CalendarRow, t: Template, defaults: { subject: string; body: string; sms_body: string }, o: { source: string; ignoreDnd: boolean; key: string; at: Date }) {
  const contact = getContact(app, a.location_id, a.contact_id);
  if (!contact) return { sent: false, complete: false };
  const vars: any = { contact: contactVars(contact), ...apptVars(app, a, cal) };
  vars.appointment.booking_url = `${app.baseUrl()}/book/${cal.slug}`;
  const en = locationEnglish(app, a.location_id);
  const chosen = en && defaults === DEFAULT_FOLLOWUP ? { subject: 'Thank you for your appointment: {{calendar.name}}', body: 'Hello {{contact.first_name|}},\n\nThank you for meeting with us on {{appointment.start_text}}. If you have questions, reply to this message.\n\n{{location.name}}', sms_body: 'Thank you for your appointment on {{appointment.start_text}}. Contact us with any questions. {{location.name}}' } : en && defaults === DEFAULT_NOSHOW ? { subject: 'We missed you', body: 'Hello {{contact.first_name|}},\n\nWe missed you at your appointment on {{appointment.start_text}}. Book a new appointment here: {{appointment.booking_url}}\n\n{{location.name}}', sms_body: 'We missed you at your appointment on {{appointment.start_text}}. Book again: {{appointment.booking_url}} – {{location.name}}' } : defaults;
  let sent = false;
  let complete = true;
  for (const channel of ['email', 'sms'] as const) {
    if (!t[channel]) continue;
    // Re-read between channels: a provider await can overlap cancellation, rescheduling or a contact change.
    const live = current(app, a.id);
    if (!live || live.start_at !== a.start_at || live.status !== a.status || live.contact_id !== a.contact_id) return { sent, complete: false };
    if (o.source === 'Terminerinnerung' && Date.now() >= Date.parse(a.start_at)) return { sent, complete: false };
    const key = [a.id, a.start_at, o.key, channel];
    const previous = app.db.get<Delivery>('SELECT status, attempts, retry_at FROM booking_deliveries WHERE appointment_id = ? AND start_at = ? AND message_key = ? AND channel = ?', ...key);
    if (previous && TERMINAL.has(previous.status)) continue;
    // A claim is never expired automatically: a crash after provider acceptance has an unknown outcome.
    const claimed = app.db.run(`INSERT INTO booking_deliveries (appointment_id, start_at, message_key, channel, status, attempts, attempted_at)
      VALUES (?, ?, ?, ?, 'sending', 1, ?)
      ON CONFLICT(appointment_id, start_at, message_key, channel) DO UPDATE SET status = 'sending', attempts = attempts + 1, attempted_at = excluded.attempted_at, retry_at = NULL
      WHERE booking_deliveries.status = 'failed' AND booking_deliveries.retry_at <= excluded.attempted_at`, ...key, o.at.toISOString());
    if (!claimed.changes) { complete = false; continue; }
    const c = getContact(app, a.location_id, a.contact_id);
    const missing = !c || !(channel === 'email' ? c.email : c.phone) || (channel === 'sms' && !smsReady(app, a.location_id));
    if (missing) {
      app.db.run("UPDATE booking_deliveries SET status = 'skipped', reason = 'unavailable' WHERE appointment_id = ? AND start_at = ? AND message_key = ? AND channel = ?", ...key);
      continue;
    }
    // sendToContact rechecks DND and consent on every attempt. Policy refusals are terminal for this start.
    let result: { id: string; status: string; retryable: boolean; outcomeUnknown?: boolean };
    let localIssue = false;
    try {
      result = await sendToContact(app, a.location_id, {
        contactId: c.id, channel, source: o.source, ignoreDnd: channel === 'email' && o.ignoreDnd,
        ...(channel === 'email' ? { subject: render(t.subject || chosen.subject, vars) } : {}),
        body: channel === 'email' ? render(t.body || chosen.body, vars) : render(t.sms_body || chosen.sms_body, vars).slice(0, 480),
      });
    } catch (e) {
      if (e instanceof AcceptedDeliveryError) {
        result = { ...e.delivery, retryable: false };
        localIssue = true;
      } else {
        // No trustworthy outcome: preserve the claim rather than replaying it, and continue with other due messages.
        app.db.run("UPDATE booking_deliveries SET reason = 'outcome_unknown' WHERE appointment_id = ? AND start_at = ? AND message_key = ? AND channel = ?", ...key);
        complete = false;
        continue;
      }
    }
    if (result.outcomeUnknown) {
      app.db.run("UPDATE booking_deliveries SET reason = 'outcome_unknown', message_id = ? WHERE appointment_id = ? AND start_at = ? AND message_key = ? AND channel = ?", result.id, ...key);
      complete = false;
      continue;
    }
    const attempts = (previous?.attempts ?? 0) + 1;
    const retry = result.status === 'failed' && result.retryable && attempts < 5;
    const status = result.status === 'failed' ? retry ? 'failed' : result.retryable ? 'abandoned' : 'skipped' : result.status;
    try {
      app.db.run(`UPDATE booking_deliveries SET status = ?, message_id = ?, reason = ?, retry_at = ?
        WHERE appointment_id = ? AND start_at = ? AND message_key = ? AND channel = ?`,
        status, result.id, localIssue ? 'local_recording' : result.status === 'failed' ? result.retryable ? 'transport' : 'policy_or_permanent' : '',
        retry ? new Date(o.at.getTime() + 5 * 60_000 * 2 ** (attempts - 1)).toISOString() : null, ...key);
    } catch {
      // The durable claim still blocks replay even if recording the final result fails.
      complete = false;
      continue;
    }
    if (retry) complete = false;
    if (result.status === 'sent' || result.status === 'logged') sent = true;
  }
  return { sent, complete };
}

const reminderDefaults = (app: App, a: any, cal: CalendarRow) => ({
  subject: cal.settings.reminder_subject || (locationEnglish(app, a.location_id) ? EN_SETTINGS : DEFAULT_SETTINGS).reminder_subject,
  body: cal.settings.reminder_body || (locationEnglish(app, a.location_id) ? EN_SETTINGS : DEFAULT_SETTINGS).reminder_body,
  sms_body: cal.settings.reminder_sms_body || (locationEnglish(app, a.location_id) ? 'Reminder: {{calendar.name}} on {{appointment.start_text}}. Cancel or reschedule: {{appointment.manage_url}} – {{location.name}}' : DEFAULT_SMS_REMINDER),
});

/** The pre-list calendar scheduler uses the same durable delivery and retry rules. */
export async function sendLegacyReminders(app: App, at = new Date()): Promise<number> {
  const rows = app.db.all<any>(`SELECT a.* FROM appointments a JOIN calendars k ON k.id = a.calendar_id
    WHERE a.status = 'confirmed' AND a.reminder_sent = 0 AND a.contact_id IS NOT NULL AND a.start_at > ?
    AND COALESCE(json_extract(k.settings, '$.reminder_hours'), 0) > 0
    AND json_extract(k.settings, '$.reminders') IS NULL
    AND julianday(a.start_at) <= julianday(?) + json_extract(k.settings, '$.reminder_hours') / 24.0
    AND a.created_at < ? ORDER BY a.start_at LIMIT 1000`, at.toISOString(), at.toISOString(), new Date(at.getTime() - 10 * 60_000).toISOString());
  let sent = 0;
  for (const row of rows) {
    const a = current(app, row.id);
    if (!a || a.status !== 'confirmed' || a.start_at !== row.start_at || a.reminder_sent || !a.contact_id) continue;
    const cal = calOf(app, a.calendar_id);
    if (!cal || cal.settings.reminders != null) continue;
    const defaults = reminderDefaults(app, a, cal);
    const result = await deliver(app, a, cal, { email: true, sms: false, subject: '', body: '', sms_body: '' }, defaults, { source: 'Terminerinnerung', ignoreDnd: true, key: 'legacy', at });
    if (result.complete) app.db.run('UPDATE appointments SET reminder_sent = 1 WHERE id = ? AND start_at = ?', a.id, a.start_at);
    if (result.sent) sent++;
  }
  return sent;
}

/** Reminders of confirmed appointments in the next 30 days whose calendar has the new reminder list. */
export async function sendReminders(app: App, at = new Date()): Promise<number> {
  const nowMs = at.getTime();
  const rows = app.db.all<any>(
    `SELECT a.* FROM appointments a JOIN calendars k ON k.id = a.calendar_id
     WHERE a.status = 'confirmed' AND a.contact_id IS NOT NULL AND a.start_at > ? AND a.start_at <= ?
     AND json_extract(k.settings, '$.reminders') IS NOT NULL ORDER BY a.start_at LIMIT 1000`,
    at.toISOString(),
    new Date(nowMs + 30 * 24 * HOUR).toISOString(),
  );
  const pause = sliceTimer(40);
  let sent = 0;
  for (const row of rows) {
    await pause();
    const a = current(app, row.id);
    if (!a || a.status !== 'confirmed' || !a.contact_id || a.start_at <= at.toISOString()) continue;
    const cal = calOf(app, a.calendar_id);
    const list: Reminder[] = Array.isArray(cal?.settings.reminders) ? cal!.settings.reminders : [];
    if (!cal || !list.length) continue;
    const done = sentOf(a);
    const start = Date.parse(a.start_at);
    const created = Date.parse(a.created_at);
    // Reminders whose moment has come and that were not sent for this start time.
    const due = list.filter((r) => done[r.id] !== a.start_at && nowMs >= start - r.hours * HOUR);
    if (!due.length) continue;
    // A reminder whose moment was before the booking is skipped (the confirmation just went out); of several due at once only the closest is sent.
    const fresh = due.filter((x) => created <= start - x.hours * HOUR + 5 * 60_000).sort((x, y) => x.hours - y.hours);
    const rem = fresh[0];
    for (const x of due) if (x !== rem) mark(app, a, x.id);
    if (!rem) continue;
    const result = await deliver(app, a, cal, rem, reminderDefaults(app, a, cal), { source: 'Terminerinnerung', ignoreDnd: true, key: rem.id, at });
    if (result.complete) mark(app, a, rem.id);
    if (result.sent) sent++;
  }
  return sent;
}

/** "Danke"-message `hours` after the end of an appointment (confirmed or showed), only for appointments from after it was switched on. */
export async function sendFollowups(app: App, at = new Date()): Promise<number> {
  const nowMs = at.getTime();
  const rows = app.db.all<any>(
    `SELECT a.* FROM appointments a JOIN calendars k ON k.id = a.calendar_id
     WHERE a.status IN ('confirmed', 'showed') AND a.contact_id IS NOT NULL AND a.end_at <= ? AND a.end_at >= ?
     AND json_extract(k.settings, '$.followup.enabled') = 1 ORDER BY a.end_at LIMIT 500`,
    at.toISOString(),
    new Date(nowMs - 30 * 24 * HOUR).toISOString(),
  );
  const pause = sliceTimer(40);
  let sent = 0;
  for (const row of rows) {
    await pause();
    const a = current(app, row.id);
    if (!a || !['confirmed', 'showed'].includes(a.status) || !a.contact_id || a.end_at > at.toISOString()) continue;
    const cal = calOf(app, a.calendar_id);
    const f: AfterMessage | undefined = cal?.settings.followup;
    if (!cal || !f?.enabled) continue;
    const done = sentOf(a);
    if (done.followup === a.start_at) continue;
    const dueAt = Date.parse(a.end_at) + f.hours * HOUR;
    if (nowMs < dueAt) continue;
    // Older than two days or from before the message was switched on: never sent (switching it on must not write to the past).
    if (nowMs - dueAt > 48 * HOUR || (f.enabled_at && Date.parse(a.end_at) < Date.parse(f.enabled_at))) {
      mark(app, a, 'followup');
      continue;
    }
    const result = await deliver(app, a, cal, f, DEFAULT_FOLLOWUP, { source: 'Terminnachfassen', ignoreDnd: false, key: 'followup', at });
    if (result.complete) mark(app, a, 'followup');
    if (result.sent) sent++;
  }
  return sent;
}

/** The "we missed you" message when an appointment is set to "nicht erschienen" (once per start time). */
export async function sendNoShow(app: App, appointment: { id: string }, at = new Date()): Promise<boolean> {
  const a = app.db.get<any>('SELECT * FROM appointments WHERE id = ?', appointment.id);
  if (!a || a.status !== 'noshow' || !a.contact_id || Date.parse(a.start_at) > at.getTime()) return false;
  const cal = calOf(app, a.calendar_id);
  const n: AfterMessage | undefined = cal?.settings.noshow;
  if (!cal || !n?.enabled) return false;
  const done = sentOf(a);
  if (done.noshow === a.start_at) return false;
  const result = await deliver(app, a, cal, n, DEFAULT_NOSHOW, { source: 'Terminnachfassen', ignoreDnd: false, key: 'noshow', at });
  if (result.complete) mark(app, a, 'noshow');
  return result.sent;
}

/** Retry only existing, due no-show failures. Never sweep historical appointments or add unattempted channels. */
export async function sendNoShowRetries(app: App, at = new Date()): Promise<number> {
  const rows = app.db.all<any>(`SELECT appointment_id, start_at, channel, message_id, attempted_at FROM booking_deliveries
    WHERE message_key = 'noshow' AND status = 'failed' AND retry_at <= ? ORDER BY retry_at LIMIT 100`, at.toISOString());
  let sent = 0;
  for (const row of rows) {
    const a = current(app, row.appointment_id);
    const cal = a ? calOf(app, a.calendar_id) : undefined;
    const n: AfterMessage | undefined = cal?.settings.noshow;
    const recipient = row.message_id ? app.db.get<{ contact_id: string }>('SELECT contact_id FROM messages WHERE id = ?', row.message_id) : undefined;
    const stale = at.getTime() - Date.parse(row.attempted_at) > 48 * HOUR || at.getTime() - Date.parse(row.start_at) > 48 * HOUR;
    const channelEnabled = row.channel === 'email' ? n?.email : row.channel === 'sms' ? n?.sms : false;
    if (!a || a.status !== 'noshow' || a.start_at !== row.start_at || !a.contact_id || recipient?.contact_id !== a.contact_id ||
      Date.parse(a.start_at) > at.getTime() || stale || !cal || !n?.enabled || !channelEnabled || sentOf(a).noshow === a.start_at) {
      app.db.run(`UPDATE booking_deliveries SET status = 'skipped', retry_at = NULL, reason = ?
        WHERE appointment_id = ? AND start_at = ? AND message_key = 'noshow' AND channel = ? AND status = 'failed'`,
        stale ? 'expired' : 'appointment_or_config_changed', row.appointment_id, row.start_at, row.channel);
      continue;
    }
    const result = await deliver(app, a, cal, { ...n, email: row.channel === 'email', sms: row.channel === 'sms' }, DEFAULT_NOSHOW,
      { source: 'Terminnachfassen', ignoreDnd: false, key: 'noshow', at });
    if (result.complete && !app.db.get(`SELECT 1 FROM booking_deliveries WHERE appointment_id = ? AND start_at = ? AND message_key = 'noshow' AND status IN ('failed', 'sending') LIMIT 1`, a.id, a.start_at)) mark(app, a, 'noshow');
    if (result.sent) sent++;
  }
  return sent;
}
