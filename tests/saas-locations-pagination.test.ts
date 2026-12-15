import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startTestApp } from './helpers.js';
import { monthKey } from '../server/services/saas.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  const db = t.app.db;
  db.run("INSERT INTO saas_plans (id, name, price_month_cents, limits, created_at, updated_at) VALUES ('p', 'Plan', 1200, '{\"emails\":100}', 't', 't')");
});
afterAll(async () => { await t.close(); });

function addAccounts(start: number, end: number) {
  const db = t.app.db;
  for (let i = start; i < end; i++) {
    const id = `loc-${String(i).padStart(3, '0')}`;
    db.run('INSERT INTO locations (id, name, created_at) VALUES (?, ?, ?)', id, `Page ${String(i).padStart(3, '0')}`, 't');
    if (i % 2 === 0) db.run("INSERT INTO saas_subscriptions (location_id, plan_id, created_at, updated_at) VALUES (?, 'p', 't', 't')", id);
    db.run("INSERT INTO saas_usage (location_id, month, metric, count) VALUES (?, ?, 'emails', ?)", id, monthKey(), i);
  }
}

async function page(limit: number, offset = 0) {
  const get = vi.spyOn(t.app.db, 'get');
  const all = vi.spyOn(t.app.db, 'all');
  try {
    const result = await t.api.get(`/api/saas/locations?limit=${limit}&offset=${offset}`);
    expect(result.status).toBe(200);
    return { rows: result.data, queries: get.mock.calls.length + all.mock.calls.length };
  } finally {
    get.mockRestore();
    all.mockRestore();
  }
}

describe('SaaS location pagination', () => {
  it('returns stable pages with detail-equivalent rows and bounded query count', async () => {
    addAccounts(0, 1);
    const small = await page(1);
    addAccounts(1, 120);
    const first = await page(50);
    const second = await page(50, 50);
    const last = await page(50, 100);
    console.log('Location query counts (small, large, second page)', small.queries, first.queries, second.queries);
    expect(first.queries).toBe(small.queries);
    expect(second.queries).toBe(first.queries);
    expect(first.queries).toBeLessThanOrEqual(6);
    expect(first.rows).toHaveLength(50);
    expect(second.rows).toHaveLength(50);
    expect(first.rows[0]).toEqual(small.rows[0]);
    const rows = [...first.rows, ...second.rows, ...last.rows];
    expect(rows).toHaveLength(121);
    expect(new Set(rows.map((r: any) => r.location_id)).size).toBe(121);
    const { counts: _counts, ...detail } = (await t.api.get('/api/saas/locations/loc-050')).data;
    expect(second.rows[0]).toEqual(detail);
    expect(second.rows[1]).toMatchObject({ plan: null, subscription: null, usage: { emails: 51, sms: 0, ai: 0 } });
    t.app.db.run('UPDATE locations SET name = ? WHERE id = ?', 'Ärger 001', 'loc-001');
    const search = await t.api.get('/api/saas/locations?q=%C3%A4RGER');
    expect(search.data.map((r: any) => r.location_id)).toEqual(['loc-001']);
    const options = await t.api.get('/api/saas/location-options');
    expect(options.data.find((r: any) => r.location_id === 'loc-119')).toEqual({ location_id: 'loc-119', name: 'Page 119' });
  });
});
