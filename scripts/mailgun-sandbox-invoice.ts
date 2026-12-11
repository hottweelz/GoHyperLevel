import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import type { FetchLike } from '../server/services/channel-kit.js';
import { startTestApp } from '../tests/helpers.js';

const usage = 'node --import tsx scripts/mailgun-sandbox-invoice.ts --recipient <authorized-test-inbox>';

export function readSandboxConfig(env: NodeJS.ProcessEnv, recipient: string) {
  const domain = (env.MAILGUN_SANDBOX_DOMAIN ?? '').trim().toLowerCase();
  const region = (env.MAILGUN_SANDBOX_REGION || 'us').toLowerCase();
  const apiKey = (env.MAILGUN_API_KEY ?? '').trim();
  if (!/^sandbox[a-z0-9]+\.mailgun\.org$/.test(domain)) throw new Error('Set MAILGUN_SANDBOX_DOMAIN to a Mailgun-issued sandbox domain.');
  if (region !== 'us' && region !== 'eu') throw new Error('MAILGUN_SANDBOX_REGION must be us or eu.');
  if (!apiKey) throw new Error('Set MAILGUN_API_KEY in the environment.');
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(recipient)) throw new Error('Specify one authorized test inbox as a plain email address.');
  return { domain, region, apiKey, recipient };
}
type SandboxConfig = ReturnType<typeof readSandboxConfig>;

interface LogEvent {
  event?: string;
  id?: string;
  severity?: string;
  domain?: { name?: string };
  recipient?: string;
  envelope?: { targets?: string };
  message?: {
    headers?: { 'message-id'?: string; to?: string };
    recipients?: string[];
    attachments?: { filename?: string; size?: number; 'content-type'?: string }[];
  };
}

const bareId = (s = '') => s.replace(/^<|>$/g, '');
const apiRoot = (region: string) => region === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net';

async function readLogs(config: SandboxConfig, messageId: string, fetcher: FetchLike): Promise<LogEvent[]> {
  const match = (attribute: string, value: string) => ({ attribute, comparator: '=', values: [{ label: value, value }] });
  const response = await fetcher(`${apiRoot(config.region)}/v1/analytics/logs`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Basic ${Buffer.from('api:' + config.apiKey).toString('base64')}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      duration: '1d', events: ['accepted', 'delivered', 'failed', 'rejected'],
      filter: { AND: [match('domain', config.domain), match('message_id', messageId)] },
      pagination: { limit: 25 },
    }),
  });
  if (!response.ok) throw new Error(`Mailgun log lookup returned HTTP ${response.status}. Check the key’s Logs access and region.`);
  const result = await response.json();
  if (!Array.isArray(result.items)) throw new Error('Mailgun returned an invalid log response.');
  return result.items;
}

async function sendTestInvoice(config: SandboxConfig, fetcher: FetchLike) {
  const t = await startTestApp({ dbFile: ':memory:', secret: randomUUID() });
  const checked = (r: { status: number; data: any }, step: string) => {
    if (r.status !== 200 && r.status !== 201) throw new Error(`${step} returned HTTP ${r.status}.`);
    return r.data;
  };
  try {
    await t.setup();
    checked(await t.api.patch('/api/location', { name: 'Sandbox Billing', timezone: 'America/New_York' }), 'Location setup');
    checked(await t.api.put('/api/invoice-settings', {
      country: 'US', invoice_language: 'en-US', default_currency: 'USD', attach_pdf: true,
      email_subject: 'Sandbox test invoice {{invoice.number}}',
      email_body: 'Fictional invoice for the Mailgun sandbox check. The attached PDF shows {{invoice.total}}. No payment is due.',
    }), 'Invoice settings');
    const contact = checked(await t.api.post('/api/contacts', { first_name: 'Sandbox', email: config.recipient }), 'Test contact');
    const draft = checked(await t.api.post('/api/invoices', {
      contact_id: contact.id, title: 'Sandbox test invoice', due_at: '2026-12-11',
      items: [{ name: 'Fictional service', qty: 1, price_cents: 100000, tax_rate: 0 }],
    }), 'Invoice creation');
    const final = checked(await t.api.post(`/api/invoices/${draft.id}/finalise`), 'Finalization');
    if (!final.locked || !final.number || final.currency !== 'USD') throw new Error('Expected a locked, numbered USD invoice.');
    const response = await t.api.raw(`/i/${draft.public_token}/pdf`);
    const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1];
    const pdf = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !filename || pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Finalized invoice PDF unavailable.');

    checked(await t.api.put('/api/settings/channels/mail/mailgun', {
      api_key: config.apiKey, domain: config.domain, region: config.region,
      fromEmail: `postmaster@${config.domain}`, activate: true,
    }), 'Mailgun setup');
    let submitStatus: number | undefined;
    // Check the exact multipart request produced by the app before it leaves the local fixture.
    t.app.services.channelFetch = async (url: string, init: RequestInit) => {
      const form = init.body;
      if (url !== `${apiRoot(config.region)}/v3/${config.domain}/messages` || init.method !== 'POST' || !(form instanceof FormData)) throw new Error('Unexpected Mailgun request.');
      if (form.getAll('to').length !== 1 || String(form.get('to')).toLowerCase() !== config.recipient.toLowerCase() || form.has('cc') || form.has('bcc')) throw new Error('Unexpected envelope recipient.');
      const [attachment, ...other] = form.getAll('attachment');
      if (!(attachment instanceof Blob) || other.length || attachment.name !== filename || attachment.type !== 'application/pdf' || !pdf.equals(Buffer.from(await attachment.arrayBuffer()))) throw new Error('Outgoing attachment differs from the finalized invoice PDF.');
      const submission = await fetcher(url, { ...init, redirect: 'error' });
      submitStatus = submission.status;
      return submission;
    };
    const send = await t.api.post(`/api/invoices/${draft.id}/send`);
    if (submitStatus && submitStatus >= 400) throw new Error(`Mailgun submission returned HTTP ${submitStatus}. Check the sandbox domain, region, key, and authorized recipient.`);
    checked(send, 'Sandbox invoice send');
    const row = t.app.db.get<{ provider_id: string }>('SELECT provider_id FROM messages WHERE contact_id = ? AND channel = ? AND status = ?', contact.id, 'email', 'sent');
    if (!row?.provider_id) throw new Error('Mailgun did not return a message ID.');
    return { messageId: bareId(row.provider_id), invoiceNumber: final.number as string, attachment: { filename, size: pdf.length, sha256: createHash('sha256').update(pdf).digest('hex') } };
  } finally {
    await t.close();
  }
}

type PollOptions = { timeoutMs?: number; pollMs?: number };

export async function runSandboxInvoice(config: SandboxConfig, fetcher: FetchLike = fetch, options: PollOptions = {}) {
  // A send-only key cannot prove receipt. Check Logs access before sending a message.
  await readLogs(config, `${randomUUID()}@${config.domain}`, fetcher);
  const sent = await sendTestInvoice(config, fetcher);
  return verifySandboxInvoice(config, sent, fetcher, options);
}

/** Check an existing submission without sending another invoice. */
export async function verifySandboxInvoice(
  config: SandboxConfig,
  sent: Awaited<ReturnType<typeof sendTestInvoice>>,
  fetcher: FetchLike = fetch,
  options: PollOptions = {},
) {
  const deadline = Date.now() + (options.timeoutMs ?? 120_000);
  try {
    do {
      const events = (await readLogs(config, sent.messageId, fetcher)).filter((e) => {
        const recipients = [e.recipient, e.envelope?.targets, ...(e.message?.recipients ?? []), e.message?.headers?.to];
        return e.domain?.name === config.domain && bareId(e.message?.headers?.['message-id']) === sent.messageId &&
          recipients.some((address) => address?.toLowerCase() === config.recipient.toLowerCase());
      });
      if (events.some((e) => e.event === 'rejected' || (e.event === 'failed' && e.severity === 'permanent'))) throw new Error('Mailgun reported a rejection or permanent failure.');
      const acceptedEventId = events.find((e) => e.event === 'accepted' && e.id)?.id;
      if (acceptedEventId) {
        for (const event of events) {
          if (!event.id || (event.event !== 'accepted' && event.event !== 'delivered')) continue;
          const file = event.message?.attachments?.find((a) =>
            a.filename === sent.attachment.filename && a['content-type']?.toLowerCase() === 'application/pdf',
          );
          // Mailgun's logged size can exceed the decoded PDF length. Compare decoded bytes at the inbox.
          if (!file?.size || !Number.isSafeInteger(file.size) || file.size < 0) continue;
          return {
            ...sent, acceptedEventId, attachmentEventId: event.id, loggedAttachmentSize: file.size,
            delivered: events.some((e) => e.event === 'delivered'),
          };
        }
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await delay(Math.min(remaining, options.pollMs ?? 3_000));
    } while (Date.now() <= deadline);
    throw new Error('Timed out waiting for a matching accepted event and PDF metadata.');
  } catch (e) {
    throw new Error(`${(e as Error).message} Check Mailgun Logs for ${sent.messageId} and ${sent.attachment.filename} (${sent.attachment.size} bytes) before sending again.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else {
    try {
      if (args.length !== 2 || args[0] !== '--recipient') throw new Error(usage);
      const result = await runSandboxInvoice(readSandboxConfig(process.env, args[1]));
      console.log(JSON.stringify(result, null, 2));
    } catch (error) {
      console.error((error as Error).message);
      process.exitCode = 1;
    }
  }
}
