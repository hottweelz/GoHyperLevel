import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pinClock, startTestApp, unpinClock } from './helpers.js';
import { Db } from '../server/core/db.js';
import { calendarsModule } from '../server/modules/calendars.js';
import { bookingDeliveryIssues, sendFollowups, sendNoShow, sendReminders } from '../server/services/booking-messages.js';

const HOUR = 3600_000;
let t: Awaited<ReturnType<typeof startTestApp>>;
let email: string[], sms: string[], emailFailures = 0, smsFailures = 0;
let duringEmail: (() => Promise<void> | void) | undefined;

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  t.app.services.emailTransports.capture = async (_loc: unknown, mail: any) => {
    email.push(mail.to);
    await duringEmail?.();
    if (emailFailures-- > 0) throw Object.assign(new Error('temporary email outage'), { responseCode: 451 });
    return { status: 'sent', providerId: 'mock-email' };
  };
  t.app.services.smsTransports.capture = async (_loc: unknown, to: string) => {
    sms.push(to);
    if (smsFailures-- > 0) throw Object.assign(new Error('temporary SMS outage'), { status: 503 });
    return { status: 'sent', providerId: 'mock-sms' };
  };
});
afterAll(async () => { await t.close(); });
beforeEach(async () => {
  t.app.db.run('DELETE FROM appointments');
  email = []; sms = []; emailFailures = 0; smsFailures = 0; duringEmail = undefined;
  await t.api.patch('/api/location', { settings: { email: { provider: 'capture' }, sms: { provider: 'capture' } } });
});

async function fixture(settings: any = { reminders: [{ hours: 24, email: true, sms: true }] }, contact: any = {}) {
  const c = await t.api.post('/api/contacts', { first_name: 'Delivery', email: `delivery-${crypto.randomUUID()}@example.com`, phone: '+12025550123', ...contact });
  expect(c.status).toBe(200);
  const cal = await t.api.post('/api/calendars', { name: `Delivery ${crypto.randomUUID()}`, settings: { confirmation_email: false, notify_team: false, ...settings } });
  expect(cal.status).toBe(200);
  const start = new Date(Date.now() + 2 * HOUR).toISOString();
  const a = { id: crypto.randomUUID(), location_id: t.api.location, calendar_id: cal.data.id, contact_id: c.data.id, title: 'Delivery', start_at: start, end_at: new Date(Date.parse(start) + HOUR).toISOString(), status: 'confirmed', manage_token: crypto.randomUUID(), created_at: new Date(Date.now() - 48 * HOUR).toISOString() };
  t.app.db.insert('appointments', a);
  return { a, c: c.data, cal: cal.data };
}
// Failures are retried on later ticks, not in a tight loop.
const later = () => new Date(Date.now() + 6 * 60_000);

describe('durable appointment delivery', () => {
  it('holds a lost provider response for review instead of repeating an accepted send', async () => {
    await fixture({ reminders: [{ hours: 24, email: true }] });
    duringEmail = () => { throw new DOMException('No reply after submission', 'TimeoutError'); };
    await sendReminders(t.app);
    duringEmail = undefined;
    await sendReminders(t.app, later());
    expect(email).toHaveLength(1);
    expect(bookingDeliveryIssues(t.app, t.api.location)).toEqual([expect.objectContaining({ reason: 'outcome_unknown' })]);
  });

  it('does not start another reminder channel after the appointment starts', async () => {
    const { a } = await fixture();
    duringEmail = () => pinClock(a.start_at);
    try { await sendReminders(t.app); } finally { unpinClock(); }
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(0);
  });

  it('retries a failed email and only then marks the reminder complete', async () => {
    const { a } = await fixture({ reminders: [{ hours: 24, email: true }] });
    emailFailures = 1;
    expect(await sendReminders(t.app)).toBe(0);
    expect(JSON.parse(t.app.db.get<any>('SELECT reminders_sent FROM appointments WHERE id = ?', a.id)!.reminders_sent)).toEqual({});
    expect(await sendReminders(t.app, later())).toBe(1);
    expect(email).toHaveLength(2);
    expect(await sendReminders(t.app, later())).toBe(0);
  });

  it('retries only the failed channel and persists its final result', async () => {
    const { a } = await fixture();
    smsFailures = 1;
    await sendReminders(t.app);
    await sendReminders(t.app, later());
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(2);
    const rows = t.app.db.all<any>('SELECT channel, status, message_id FROM booking_deliveries WHERE appointment_id = ? ORDER BY channel', a.id);
    expect(rows).toEqual([{ channel: 'email', status: 'sent', message_id: expect.any(String) }, { channel: 'sms', status: 'sent', message_id: expect.any(String) }]);
  });

  it('does not duplicate either channel during overlapping runs', async () => {
    await fixture();
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    duringEmail = async () => { started(); await blocked; };
    const first = sendReminders(t.app);
    await entered;
    const second = sendReminders(t.app);
    await second;
    release();
    await first;
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(1);
  });

  it('keeps DND suppression terminal after the contact opts in', async () => {
    const { c } = await fixture(undefined, { dnd: true });
    await sendReminders(t.app);
    t.app.db.run('UPDATE contacts SET dnd = 0 WHERE id = ?', c.id);
    await sendReminders(t.app, later());
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(0);
  });

  it('rechecks channel consent before retry and does not deliver after later opt-in', async () => {
    const { a } = await fixture();
    smsFailures = 1;
    await sendReminders(t.app);
    const original = t.app.services.consentGate;
    try {
      t.app.services.consentGate = (input: any) => input.channel === 'sms' ? { blocked: 'no consent' } : original?.(input);
      await sendReminders(t.app, later());
    } finally { t.app.services.consentGate = original; }
    await sendReminders(t.app, new Date(Date.now() + 30 * 60_000));
    expect(t.app.db.get("SELECT status, retry_at FROM booking_deliveries WHERE appointment_id = ? AND channel = 'sms'", a.id)).toEqual({ status: 'skipped', retry_at: null });
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(1);
  });

  it('does not backfill a channel after the provider or destination is added', async () => {
    const { c } = await fixture(undefined, { phone: '' });
    await sendReminders(t.app);
    t.app.db.run('UPDATE contacts SET phone = ? WHERE id = ?', '+12025550123', c.id);
    await sendReminders(t.app, later());
    expect(sms).toHaveLength(0);
    expect(email).toHaveLength(1);
  });

  it('rechecks cancellation between channels', async () => {
    const { a } = await fixture();
    duringEmail = () => { t.app.db.run("UPDATE appointments SET status = 'cancelled' WHERE id = ?", a.id); };
    await sendReminders(t.app);
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(0);
  });

  it('does not send stale second-channel content after a reschedule and allows the new start', async () => {
    const { a } = await fixture();
    const moved = new Date(Date.now() + 3 * HOUR).toISOString();
    duringEmail = () => { t.app.db.run('UPDATE appointments SET start_at = ? WHERE id = ?', moved, a.id); };
    await sendReminders(t.app);
    expect(sms).toHaveLength(0);
    duringEmail = undefined;
    await sendReminders(t.app, later());
    expect(email).toHaveLength(2);
    expect(sms).toHaveLength(1);
  });

  it('keeps previously completed JSON markers authoritative', async () => {
    const { a } = await fixture();
    t.app.db.run('UPDATE appointments SET reminders_sent = ? WHERE id = ?', JSON.stringify({ h24: a.start_at }), a.id);
    await sendReminders(t.app);
    expect(email).toHaveLength(0);
    expect(sms).toHaveLength(0);
  });

  it('retries the legacy scheduler email after provider failure', async () => {
    const { a } = await fixture({ reminder_hours: 24 });
    emailFailures = 1;
    await t.app.tick();
    expect(t.app.db.get<any>('SELECT reminder_sent FROM appointments WHERE id = ?', a.id)!.reminder_sent).toBe(0);
    // Retry delay is in the durable claim; advancing its due time avoids unrelated scheduler clock changes.
    t.app.db.run("UPDATE booking_deliveries SET retry_at = '2000-01-01T00:00:00.000Z' WHERE appointment_id = ?", a.id);
    await t.app.tick();
    expect(email).toHaveLength(2);
    expect(t.app.db.get<any>('SELECT reminder_sent FROM appointments WHERE id = ?', a.id)!.reminder_sent).toBe(1);
  });

  it('does not retry immediately or continue after five failed attempts', async () => {
    const { a } = await fixture({ reminders: [{ hours: 24, email: true }] });
    emailFailures = 10;
    const at = new Date();
    await sendReminders(t.app, at);
    await sendReminders(t.app, at);
    expect(email).toHaveLength(1);
    for (const minutes of [5, 15, 35, 75, 120]) await sendReminders(t.app, new Date(at.getTime() + minutes * 60_000));
    expect(email).toHaveLength(5);
    expect(bookingDeliveryIssues(t.app, t.api.location)).toEqual([expect.objectContaining({ appointment_id: a.id, status: 'abandoned', attempts: 5 })]);
    expect(bookingDeliveryIssues(t.app, 'other-location')).toEqual([]);
  });

  it('never replays an ambiguous claim after a restart', async () => {
    const { a } = await fixture({ reminders: [{ hours: 24, email: true }] });
    t.app.db.insert('booking_deliveries', { appointment_id: a.id, start_at: a.start_at, message_key: 'h24', channel: 'email', status: 'sending', attempts: 1, attempted_at: new Date(Date.now() - HOUR).toISOString() });
    const restarted = await startTestApp({ dbFile: t.app.config.dbFile, dataDir: t.app.config.dataDir });
    try {
      restarted.app.services.emailTransports.capture = t.app.services.emailTransports.capture;
      await sendReminders(restarted.app, later());
      expect(email).toHaveLength(0);
      expect(bookingDeliveryIssues(restarted.app, t.api.location)).toEqual([expect.objectContaining({ status: 'sending', attempts: 1 })]);
    } finally { await restarted.close(); }
  });

  it('does not retry a permanent provider refusal', async () => {
    await fixture({ reminders: [{ hours: 24, email: true }] });
    const transport = t.app.services.emailTransports.capture;
    try {
      t.app.services.emailTransports.capture = async () => { email.push('refused'); throw Object.assign(new Error('invalid recipient'), { status: 400 }); };
      await sendReminders(t.app);
      await sendReminders(t.app, later());
      expect(email).toHaveLength(1);
    } finally { t.app.services.emailTransports.capture = transport; }
  });

  it('records provider acceptance despite an activity-write failure and continues other rows', async () => {
    const first = await fixture({ reminders: [{ hours: 24, email: true }] });
    await fixture({ reminders: [{ hours: 24, email: true }] });
    const insert = t.app.db.insert.bind(t.app.db);
    let failed = false;
    t.app.db.insert = (table, row) => {
      if (table === 'activities' && row.contact_id === first.c.id && !failed) { failed = true; throw new Error('local activity write failed'); }
      return insert(table, row);
    };
    try {
      await sendReminders(t.app);
      await sendReminders(t.app, later());
      expect(email).toHaveLength(2);
      expect(t.app.db.get<any>('SELECT status, reason FROM booking_deliveries WHERE appointment_id = ?', first.a.id)).toEqual({ status: 'sent', reason: 'local_recording' });
    } finally { t.app.db.insert = insert; }
  });

  it.each(['messages', 'booking_deliveries'])('does not replay acceptance after a %s outcome-write failure', async (table) => {
    const { a } = await fixture({ reminders: [{ hours: 24, email: true }] });
    await fixture({ reminders: [{ hours: 24, email: true }] });
    const run = t.app.db.run.bind(t.app.db);
    let failed = false;
    t.app.db.run = (sql, ...params) => {
      if (sql.startsWith(`UPDATE ${table} SET status = ?`) && params[0] === 'sent' && !failed) { failed = true; throw new Error('local outcome write failed'); }
      return run(sql, ...params);
    };
    try {
      await sendReminders(t.app);
      await sendReminders(t.app, later());
      expect(email).toHaveLength(2);
      expect(t.app.db.get<any>('SELECT status FROM booking_deliveries WHERE appointment_id = ?', a.id)!.status).toBe(table === 'messages' ? 'sent' : 'sending');
    } finally { t.app.db.run = run; }
  });

  it('does not backfill SMS after configuring its provider', async () => {
    await fixture();
    await t.api.patch('/api/location', { settings: { sms: { provider: 'log' } } });
    await sendReminders(t.app);
    await t.api.patch('/api/location', { settings: { sms: { provider: 'capture' } } });
    await sendReminders(t.app, later());
    expect(email).toHaveLength(1); expect(sms).toHaveLength(0);
  });

  it('keeps successful SMS complete while retrying email across app restart', async () => {
    await fixture();
    emailFailures = 1;
    await sendReminders(t.app);
    const restarted = await startTestApp({ dbFile: t.app.config.dbFile, dataDir: t.app.config.dataDir });
    try {
      restarted.app.services.emailTransports.capture = t.app.services.emailTransports.capture;
      restarted.app.services.smsTransports.capture = t.app.services.smsTransports.capture;
      await sendReminders(restarted.app, later());
      expect(email).toHaveLength(2); expect(sms).toHaveLength(1);
    } finally { await restarted.close(); }
  });

  it('adds the delivery ledger without changing historical appointments or markers', () => {
    const db = new Db(':memory:');
    try {
      db.raw.exec('CREATE TABLE locations (id TEXT PRIMARY KEY); CREATE TABLE contacts (id TEXT PRIMARY KEY);');
      for (const [name, sql] of calendarsModule.migrations!.slice(0, 2)) db.migrate(`calendars:${name}`, sql);
      db.insert('locations', { id: 'legacy' });
      db.insert('calendars', { id: 'cal', location_id: 'legacy', name: 'Legacy', slug: 'legacy', created_at: '2026-01-01' });
      db.insert('appointments', { id: 'appointment', calendar_id: 'cal', location_id: 'legacy', title: 'Legacy', start_at: '2026-01-02', end_at: '2026-01-03', reminder_sent: 1, reminders_sent: '{"h24":"2026-01-02"}', manage_token: 'legacy-token', created_at: '2026-01-01' });
      const before = db.all('SELECT * FROM appointments');
      const [name, sql] = calendarsModule.migrations!.find(([name]) => name === '003-booking-deliveries')!;
      db.migrate(`calendars:${name}`, sql);
      db.migrate(`calendars:${name}`, sql);
      expect(db.all('SELECT * FROM appointments')).toEqual(before);
      expect(db.all('SELECT * FROM booking_deliveries')).toEqual([]);
      expect(db.all('PRAGMA foreign_key_check')).toEqual([]);
    } finally { db.close(); }
  });

  it('retries follow-up and no-show failures without duplicating successful channels', async () => {
    const config = { enabled: true, hours: 0, email: true, sms: true };
    const { a } = await fixture({ followup: config, noshow: config });
    t.app.db.run('UPDATE appointments SET start_at = ?, end_at = ? WHERE id = ?', new Date(Date.now() - 2 * HOUR).toISOString(), new Date(Date.now() - HOUR).toISOString(), a.id);
    // These records predate configuration only to exercise delivery; enable time is irrelevant here.
    const cal = t.app.db.get<any>('SELECT settings FROM calendars WHERE id = ?', a.calendar_id)!;
    const settings = JSON.parse(cal.settings);
    settings.followup.enabled_at = null; settings.noshow.enabled_at = null;
    t.app.db.run('UPDATE calendars SET settings = ? WHERE id = ?', JSON.stringify(settings), a.calendar_id);
    smsFailures = 1;
    await sendFollowups(t.app);
    await sendFollowups(t.app, later());
    expect(email).toHaveLength(1); expect(sms).toHaveLength(2);
    t.app.db.run("UPDATE appointments SET status = 'noshow' WHERE id = ?", a.id);
    smsFailures = 1;
    await sendNoShow(t.app, a);
    await sendNoShow(t.app, a, later());
    expect(email).toHaveLength(2); expect(sms).toHaveLength(4);
  });
});

// Dedicated no-show scheduler regressions. Retry ticks must never become a historical send sweep.
describe('no-show scheduler retry', () => {
  async function failedNoShow(emailEnabled = true) {
    const f = await fixture({ noshow: { enabled: true, email: emailEnabled, sms: true } });
    t.app.db.run("UPDATE appointments SET status = 'noshow', start_at = ?, end_at = ? WHERE id = ?", new Date(Date.now() - 2 * HOUR).toISOString(), new Date(Date.now() - HOUR).toISOString(), f.a.id);
    smsFailures = 1;
    await sendNoShow(t.app, f.a);
    t.app.db.run("UPDATE booking_deliveries SET retry_at = '2000-01-01T00:00:00.000Z' WHERE appointment_id = ? AND status = 'failed'", f.a.id);
    return f;
  }

  it('retries the failed no-show channel through the real app tick', async () => {
    const { a } = await failedNoShow();
    await t.app.tick();
    await t.app.tick();
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(2);
    expect(t.app.db.get<any>("SELECT status, attempts FROM booking_deliveries WHERE appointment_id = ? AND channel = 'sms'", a.id)).toEqual({ status: 'sent', attempts: 2 });
  });

  it('does not backfill a newly enabled or previously unattempted channel', async () => {
    const { a, cal } = await failedNoShow(false);
    const settings = JSON.parse(t.app.db.get<any>('SELECT settings FROM calendars WHERE id = ?', cal.id)!.settings);
    settings.noshow.email = true;
    t.app.db.run('UPDATE calendars SET settings = ? WHERE id = ?', JSON.stringify(settings), cal.id);
    await t.app.tick();
    expect(email).toHaveLength(0);
    expect(sms).toHaveLength(2);
    expect(t.app.db.all<any>("SELECT channel FROM booking_deliveries WHERE appointment_id = ?", a.id)).toEqual([{ channel: 'sms' }]);
  });

  it.each(['cancelled', 'moved', 'disabled', 'stale'])('expires a %s retry without contacting a provider', async (change) => {
    const { a, cal } = await failedNoShow();
    if (change === 'cancelled') t.app.db.run("UPDATE appointments SET status = 'cancelled' WHERE id = ?", a.id);
    if (change === 'moved') t.app.db.run('UPDATE appointments SET start_at = ? WHERE id = ?', new Date(Date.now() + HOUR).toISOString(), a.id);
    if (change === 'disabled') {
      const settings = JSON.parse(t.app.db.get<any>('SELECT settings FROM calendars WHERE id = ?', cal.id)!.settings);
      settings.noshow.enabled = false;
      t.app.db.run('UPDATE calendars SET settings = ? WHERE id = ?', JSON.stringify(settings), cal.id);
    }
    if (change === 'stale') t.app.db.run('UPDATE booking_deliveries SET attempted_at = ? WHERE appointment_id = ?', new Date(Date.now() - 49 * HOUR).toISOString(), a.id);
    await t.app.tick();
    expect(email).toHaveLength(1);
    expect(sms).toHaveLength(1);
    expect(t.app.db.get<any>("SELECT status, retry_at FROM booking_deliveries WHERE appointment_id = ? AND channel = 'sms'", a.id)).toEqual({ status: 'skipped', retry_at: null });
  });
});
