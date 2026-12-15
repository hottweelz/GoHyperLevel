import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
});
afterAll(async () => {
  await t.close();
});

describe('calendar availability validation', () => {
  it.each([
    ['hour 24 start', [['24:00', '24:01']]],
    ['hour 24 end', [['23:00', '24:00']]],
    ['hour 99', [['09:00', '99:00']]],
    ['minute 60', [['09:60', '10:00']]],
    ['minute 99', [['09:00', '10:99']]],
  ])('rejects invalid %s on create and edit', async (_label, windows) => {
    const response = await t.api.post('/api/calendars', {
      name: `Bad ${_label}`,
      availability: { mon: windows },
    });

    expect(response.status).toBe(400);

    const created = await t.api.post('/api/calendars', { name: `Editable ${_label}`, availability: { mon: [['09:00', '10:00']] } });
    expect(created.status).toBe(200);
    expect((await t.api.patch(`/api/calendars/${created.data.id}`, { availability: { mon: windows } })).status).toBe(400);
    expect((await t.api.get('/api/calendars')).data.find((calendar: any) => calendar.id === created.data.id).availability).toEqual({ mon: [['09:00', '10:00']] });
  });

  it('rejects overlapping windows on create and edit', async () => {
    const invalid = { mon: [['09:00', '11:00'], ['10:00', '12:00']] };
    expect((await t.api.post('/api/calendars', { name: 'Overlap create', availability: invalid })).status).toBe(400);

    const created = await t.api.post('/api/calendars', { name: 'Editable', availability: { mon: [['09:00', '12:00']] } });
    expect(created.status).toBe(200);
    expect((await t.api.patch(`/api/calendars/${created.data.id}`, { availability: invalid })).status).toBe(400);
    expect((await t.api.get(`/api/calendars`)).data.find((calendar: any) => calendar.id === created.data.id).availability).toEqual({ mon: [['09:00', '12:00']] });
  });

  it('accepts edge-of-day and adjacent windows without merging or dropping them', async () => {
    const availability = { mon: [['00:00', '09:00'], ['09:00', '23:59']] };
    const created = await t.api.post('/api/calendars', { name: 'Full day', availability });

    expect(created.status).toBe(200);
    expect(created.data.availability).toEqual(availability);
    expect((await t.api.patch(`/api/calendars/${created.data.id}`, { availability })).data.availability).toEqual(availability);
  });
});
