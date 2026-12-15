import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as offsite from '../server/services/backup-offsite.js';
import { startTestApp } from './helpers.js';

// The fallback permits the identical HTTP regression to run against unmodified main.
const verify = (file: string, quick = false) => (
  (offsite as typeof offsite & { verifyDbAsync?: typeof offsite.verifyDb }).verifyDbAsync ?? offsite.verifyDb
)(file, quick);

function request(url: string, headers: Record<string, string>): Promise<number> {
  const start = performance.now();
  return new Promise((resolve, reject) => {
    get(url, { headers }, (res) => {
      res.resume();
      res.on('end', () => res.statusCode === 200 ? resolve(performance.now() - start) : reject(new Error(`HTTP ${res.statusCode}`)));
    }).on('error', reject);
  });
}

describe('offsite SQLite verification', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pghl-verify-'));
  const file = join(dir, 'snapshot.db');
  beforeAll(() => {
    const db = new DatabaseSync(file);
    try {
      db.exec('CREATE TABLE contacts (id INTEGER PRIMARY KEY, name TEXT); CREATE TABLE messages (id INTEGER PRIMARY KEY, body TEXT); BEGIN');
      const contact = db.prepare('INSERT INTO contacts (name) VALUES (?)');
      for (let i = 0; i < 100_000; i++) contact.run(`Fictional contact ${i}`);
      const message = db.prepare('INSERT INTO messages (body) VALUES (?)');
      // A growing CRM: 100k contacts, 500k messages, about 688 MB. No production data.
      const body = 'Fictional customer conversation. '.repeat(40);
      for (let i = 0; i < 500_000; i++) message.run(body);
      db.exec('COMMIT');
    } finally {
      db.close();
    }
  }, 60_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it.each([true, false])('keeps HTTP p95 below 200 ms at 10 clients during real verification (quick=%s)', async (quick) => {
    const test = await startTestApp();
    try {
      await test.setup();
      const url = `${test.base}/api/contacts`;
      const headers = { cookie: test.api.cookie, 'x-location-id': test.api.location };
      await request(url, headers);
      // Keep ten clients active through worker startup AND the real SQLite scan.
      const samples: number[] = [];
      let finished = false;
      const requests = Promise.all(Array.from({ length: 10 }, async () => {
        do { samples.push(await request(url, headers)); } while (!finished);
      }));
      const start = performance.now();
      let result;
      try { result = await verify(file, quick); } finally { finished = true; }
      const verificationMs = performance.now() - start;
      await requests;
      samples.sort((a, b) => a - b);
      const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
      console.log(JSON.stringify({ quick, bytes: statSync(file).size, verificationMs, requests: samples.length, clients: 10, p95, budgetMs: 200 }));
      expect(result).toEqual({ integrity: 'ok', rows: { contacts: 100_000, messages: 500_000 } });
      expect(p95).toBeLessThan(200);
    } finally {
      await test.close();
    }
  }, 60_000);

  it('keeps the read-only missing-file and malformed-file errors', async () => {
    for (const target of [join(dir, 'missing.db'), join(dir, 'malformed.db')]) {
      if (target.endsWith('malformed.db')) writeFileSync(target, 'not a SQLite database');
      let expected: Error | undefined;
      try { offsite.verifyDb(target); } catch (error) { expected = error as Error; }
      expect(expected).toBeDefined();
      await expect(Promise.resolve().then(() => verify(target))).rejects.toMatchObject({
        name: expected!.name,
        message: expected!.message,
        code: (expected as NodeJS.ErrnoException).code,
      });
    }
  });
});
