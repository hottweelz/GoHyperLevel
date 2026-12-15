import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { berlinDay, startTestApp } from './helpers.js';
import { saveConnection } from '../server/services/ads-store.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc: string;
let posts: string[];

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  saveConnection(t.app, loc, 'meta', { config: { ad_account_id: '111', currency: 'EUR' }, secrets: { token: 'test' } });
  t.app.services.adsFetch = async (_url: any, init: any) => {
    if (init?.method === 'POST') posts.push(String(init.body));
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
});
afterAll(async () => { await t.close(); });
beforeEach(() => {
  posts = [];
  for (const table of ['ads_rule_log', 'ads_rules', 'ads_remote', 'ads_daily']) t.app.db.run(`DELETE FROM ${table} WHERE location_id = ?`, loc);
  t.app.db.run("INSERT INTO ads_remote (location_id, platform, campaign_id, name, status, updated_at) VALUES (?, 'meta', '123', 'Test', 'active', ?)", loc, new Date().toISOString());
});
function daily(currency: string, offset: number, spend = 1000) {
  t.app.db.run("INSERT INTO ads_daily (location_id, platform, campaign_id, campaign_name, date, spend_cents, impressions, clicks, leads, currency, updated_at) VALUES (?, 'meta', '123', 'Test', ?, ?, 1000, 100, 1, ?, ?)", loc, berlinDay(offset), spend, currency, new Date().toISOString());
}
async function rule(metric: string, op: string, value: number, min_spend_cents = 0) {
  const response = await t.api.post('/api/ads/rules', { metric, op, value, min_spend_cents, window_days: 3, action: 'pause' });
  expect(response.status).toBe(200);
}
async function run(dry: boolean) { return (await t.api.post('/api/ads/rules/run', { dry_run: dry, fresh: false })).data; }

describe('currency-safe ad rule runner', () => {
  it.each([
    ['spend', '>', 100], ['spend', '<', 3000], ['cpc', '<', 100], ['cpl', '>', 100],
    ['leads', '>', 0, 1], ['ctr', '>', 0, 1],
  ])('skips mixed history for %s %s %s with minimum %s', async (metric, op, value, minimum = 0) => {
    daily('EUR', 0); daily('USD', -1);
    await rule(metric as string, op as string, value as number, minimum as number);
    expect((await run(true)).hits).toEqual([]);
    expect((await run(false)).hits).toEqual([]);
    expect(posts).toEqual([]);
  });
  it('does not mistake mixed zero spend for a low-spend hit', async () => {
    daily('EUR', 0, 0); daily('USD', -1, 0);
    await rule('spend', '<', 1);
    expect((await run(true)).hits).toEqual([]);
    expect((await run(false)).hits).toEqual([]);
    expect(posts).toEqual([]);
  });
  it('skips a single history currency that differs from the account', async () => {
    daily('USD', 0);
    await rule('spend', '>', 1);
    expect((await run(true)).hits).toEqual([]);
    expect((await run(false)).hits).toEqual([]);
    expect(posts).toEqual([]);
  });
  it('skips a history with an unknown currency', async () => {
    daily('', 0);
    await rule('spend', '<', 2000);
    expect((await run(true)).hits).toEqual([]);
    expect((await run(false)).hits).toEqual([]);
    expect(posts).toEqual([]);
  });
  it('skips a monetary rule across accounts with different currencies', async () => {
    saveConnection(t.app, loc, 'google', { config: { currency: 'USD' } });
    try {
      daily('EUR', 0);
      await rule('spend', '>', 1);
      expect((await run(true)).hits).toEqual([]);
      expect((await run(false)).hits).toEqual([]);
      expect(posts).toEqual([]);
    } finally {
      t.app.db.run("DELETE FROM ads_accounts WHERE location_id = ? AND platform = 'google'", loc);
    }
  });
  it('still evaluates mixed history for nonmonetary rules without a minimum', async () => {
    daily('EUR', 0); daily('USD', -1);
    await rule('leads', '>', 1);
    expect((await run(true)).hits).toHaveLength(1);
    expect((await run(false)).hits[0].result).toBe('pausiert');
    expect(posts).toHaveLength(1);
  });
  it('pauses with a matching single currency as a positive control', async () => {
    daily('EUR', 0);
    await rule('spend', '>', 1);
    expect((await run(true)).hits).toHaveLength(1);
    expect((await run(false)).hits[0].result).toBe('pausiert');
    expect(posts).toHaveLength(1);
  });
});
