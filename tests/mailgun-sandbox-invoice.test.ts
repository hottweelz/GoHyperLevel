import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readSandboxConfig, runSandboxInvoice } from '../scripts/mailgun-sandbox-invoice.js';

const env = (overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  MAILGUN_API_KEY: `mock-key-${randomUUID()}`,
  MAILGUN_SANDBOX_DOMAIN: 'sandboxa1b2c3.mailgun.org',
  MAILGUN_SANDBOX_REGION: 'us',
  ...overrides,
});
const recipient = 'invoice-test@example.test';
const logsUrl = 'https://api.mailgun.net/v1/analytics/logs';
const sendUrl = 'https://api.mailgun.net/v3/sandboxa1b2c3.mailgun.org/messages';

it('sends one finalized invoice PDF and returns correlated accepted log proof', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  let attachment: { filename: string; size: number; loggedSize: number } | undefined;
  const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    if (url === logsUrl) {
      const request = JSON.parse(String(init?.body));
      expect(request.events).toContain('accepted');
      const logReads = calls.filter((call) => call.url === logsUrl).length;
      if (logReads === 1) return Response.json({ items: [] });
      expect(request.filter.AND).toEqual(expect.arrayContaining([
        expect.objectContaining({ attribute: 'domain', values: [expect.objectContaining({ value: 'sandboxa1b2c3.mailgun.org' })] }),
        expect.objectContaining({ attribute: 'message_id', values: [expect.objectContaining({ value: 'sandbox-message-456@sandboxa1b2c3.mailgun.org' })] }),
      ]));
      expect(attachment).toBeDefined();
      return Response.json({ items: [{
        id: 'event-accepted-123', event: 'accepted',
        domain: { name: 'sandboxa1b2c3.mailgun.org' }, recipient,
        message: {
          headers: { 'message-id': 'sandbox-message-456@sandboxa1b2c3.mailgun.org' },
          attachments: [{ filename: attachment!.filename, 'content-type': 'application/pdf', size: attachment!.loggedSize }],
        },
      }] });
    }
    expect(url).toBe(sendUrl);
    expect(init?.method).toBe('POST');
    expect(init?.redirect).toBe('error');
    expect(init?.body).toBeInstanceOf(FormData);
    const form = init!.body as FormData;
    expect(form.getAll('to')).toEqual([recipient]);
    expect(form.has('cc')).toBe(false);
    expect(form.has('bcc')).toBe(false);
    const files = form.getAll('attachment');
    expect(files).toHaveLength(1);
    const file = files[0] as File;
    const bytes = Buffer.from(await file.arrayBuffer());
    expect(file.type).toBe('application/pdf');
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.toString('latin1')).toContain('$1,000.00');
    attachment = { filename: file.name, size: bytes.length, loggedSize: 6239 };
    return Response.json({ id: `<sandbox-message-456@sandboxa1b2c3.mailgun.org>` });
  };

  const result = await runSandboxInvoice(readSandboxConfig(env(), recipient), fetcher, { timeoutMs: 0 });
  expect(calls.filter((call) => call.url === sendUrl)).toHaveLength(1);
  expect(calls.filter((call) => call.url === logsUrl)).toHaveLength(2);
  expect(result.messageId).toBe('sandbox-message-456@sandboxa1b2c3.mailgun.org');
  expect(result.acceptedEventId).toBe('event-accepted-123');
  expect(result.attachment).toMatchObject({ filename: attachment!.filename, size: attachment!.size });
  expect(result.attachment.size).not.toBe(result.loggedAttachmentSize);
  expect(result.loggedAttachmentSize).toBe(6239);
});

it('rejects domains that are not Mailgun sandbox domains and rejects recipient lists', () => {
  for (const domain of [
    'mg.example.com',
    'sandboxa1b2c3.mailgun.org.attacker.test',
    'sandbox.mailgun.org',
    'sandboxa1b2c3.mailgun.com',
  ]) {
    expect(() => readSandboxConfig(env({ MAILGUN_SANDBOX_DOMAIN: domain }), recipient)).toThrow(/sandbox domain/i);
  }
  expect(() => readSandboxConfig(env(), `${recipient},other@example.test`)).toThrow(/one authorized test inbox/i);
});

it('checks Logs access before sending and stops on permission denial', async () => {
  const calls: string[] = [];
  const fetcher = async (url: string): Promise<Response> => {
    calls.push(url);
    return new Response('forbidden', { status: 403 });
  };
  await expect(runSandboxInvoice(readSandboxConfig(env(), recipient), fetcher, { timeoutMs: 0 }))
    .rejects.toThrow(/Logs access/i);
  expect(calls).toEqual([logsUrl]);
});

it.each([
  { error: 'missing attachment metadata', omitFile: true },
  { error: 'zero attachment size', size: 0 },
  { error: 'absent attachment size', size: undefined },
  { error: 'mismatching attachment filename', filename: 'other.pdf' },
  { error: 'mismatching message ID', messageId: 'other@sandboxa1b2c3.mailgun.org' },
])('$error never counts as proof and does not resend', async (row) => {
  const messageId = 'sandbox-message-456@sandboxa1b2c3.mailgun.org';
  let sends = 0;
  let filename = '';
  const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
    if (url === sendUrl) {
      sends++;
      const file = (init!.body as FormData).get('attachment') as File;
      filename = file.name;
      return Response.json({ id: `<${messageId}>` });
    }
    expect(url).toBe(logsUrl);
    if (sends === 0) return Response.json({ items: [] });
    const file = {
      filename: row.filename ?? filename,
      'content-type': 'application/pdf',
      size: 'size' in row ? row.size : 6239,
    };
    return Response.json({ items: [{
      id: 'accepted-without-file-proof', event: 'accepted', domain: { name: 'sandboxa1b2c3.mailgun.org' }, recipient,
      message: {
        headers: { 'message-id': row.messageId ?? messageId },
        attachments: row.omitFile ? [] : [file],
      },
    }] });
  };
  await expect(runSandboxInvoice(readSandboxConfig(env(), recipient), fetcher, { timeoutMs: 0 }))
    .rejects.toThrow(/matching accepted event and PDF metadata/i);
  expect(filename).toMatch(/^Invoice-.*\.pdf$/);
  expect(sends).toBe(1);
});
