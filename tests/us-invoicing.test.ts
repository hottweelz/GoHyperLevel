import { expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

it('sends the finalized New York invoice as the PDF shown on its public link', async () => {
  const t = await startTestApp();
  try {
    await t.setup();
    await t.api.patch('/api/location', { timezone: 'America/New_York' });
    expect((await t.api.put('/api/invoice-settings', { invoice_language: 'en-US', default_currency: 'USD', country: 'US' })).status).toBe(200);
    const contact = await t.api.post('/api/contacts', { first_name: 'Robin', email: 'robin@example.com' });
    const draft = await t.api.post('/api/invoices', {
      contact_id: contact.data.id, issued_at: '2026-12-01T16:00:00Z', due_at: '2026-12-11',
      items: [{ name: 'Design work', qty: 1, price_cents: 100000, tax_rate: 0 }],
    });
    expect(draft.data.currency).toBe('USD');

    const mail: FormData[] = [];
    t.app.services.channelFetch = async (url: string, init: RequestInit) => {
      expect(url).toBe('https://api.mailgun.net/v3/sandbox.example.com/messages');
      mail.push(await new Request(url, init).formData());
      return Response.json({ id: '<test@example.com>' });
    };
    const provider = await t.api.put('/api/settings/channels/mail/mailgun', {
      api_key: 'test-placeholder-for-mock', domain: 'sandbox.example.com', region: 'us', fromEmail: 'billing@example.com', activate: true,
    });
    expect(provider.status).toBe(200);
    const sendPath = `/api/invoices/${draft.data.id}/send`;
    const sent = await t.api.post(sendPath);
    expect(sent.status, JSON.stringify(sent.data)).toBe(200);
    expect(sent.data.locked).toBe(true);
    expect(mail).toHaveLength(1);
    expect(mail[0].get('subject')).toBe(`Invoice ${sent.data.number} from Testfirma`);
    const publicPath = `/i/${draft.data.public_token}`;
    const page = await (await t.api.raw(publicPath)).text();
    const pdf = Buffer.from(await (await t.api.raw(`${publicPath}/pdf`)).arrayBuffer());
    const attachment = mail[0].get('attachment') as File;
    expect(attachment.name).toBe(`Invoice-${sent.data.number}.pdf`);
    expect(attachment.type).toBe('application/pdf');
    expect(Buffer.from(await attachment.arrayBuffer())).toEqual(pdf);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(page).toContain('lang="en-US"');
    expect(page).toContain('Download PDF');
    for (const surface of [page, pdf.toString('latin1'), mail[0].get('text'), mail[0].get('html')]) {
      expect(surface).toContain('12/11/2026');
      expect(surface).toContain('$1,000.00');
      expect(surface).not.toMatch(/Rechnung-Nr\.|Einzelpreis|Fällig|PDF im Anhang/);
    }
    expect((await t.api.patch(`/api/invoices/${draft.data.id}`, { title: 'Revised design work' })).status).toBe(409);

    // Location edits affect new documents. A finalized document keeps its language and hash.
    expect((await t.api.put('/api/invoice-settings', {
      invoice_language: 'de-DE', email_subject: 'Billing {{invoice.number}}', email_body: 'Due {{invoice.due_date}} for {{invoice.total}}.',
    })).status).toBe(200);
    expect((await t.api.get(`/api/invoices/${draft.data.id}/verify`)).data.ok).toBe(true);
    expect(await (await t.api.raw(publicPath)).text()).toBe(page);
    expect((await t.api.post(sendPath)).status).toBe(200);
    expect(mail[1].get('subject')).toBe(`Billing ${sent.data.number}`);
    expect(mail[1].get('text')).toContain('Due 12/11/2026 for $1,000.00.');
  } finally {
    await t.close();
  }
});
