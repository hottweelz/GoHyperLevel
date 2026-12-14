import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { encryptFile, parseBackupKey } from '../server/services/backup-crypto.js';
import { objectKeys, offsiteConfig, restoreSnapshot } from '../server/services/backup-offsite.js';
import type { S3Client } from '../server/services/s3-lite.js';

const key = parseBackupKey('11'.repeat(32));
const stamp = '2026-10-10T14-00-00Z';
let root: string;
let objects: Map<string, Buffer>;
let cfg: NonNullable<ReturnType<typeof offsiteConfig>['config']>;
let local: string;
let live: string;
let previousDataDir: string | undefined;
let interrupted: string | undefined;
let original: Buffer;
const fakeS3 = () => ({
  getToFile: async (k: string, dest: string) => {
    const b = objects.get(k);
    if (!b) throw new Error('missing');
    writeFileSync(dest, interrupted === k ? b.subarray(0, 50) : b);
    if (interrupted === k) throw new Error('interrupted');
  }
}) as unknown as S3Client;
async function put(keyName: string, body: Buffer | string) {
  const src = join(root, 'plain');
  const enc = join(root, 'encrypted');
  writeFileSync(src, body);
  await encryptFile(src, enc, key, { gzip: true });
  objects.set(keyName, readFileSync(enc));
}
async function manifest(files: [string, string, number][] = [['uploads/a.txt', 'files/a.enc', 5]]) {
  await put(objectKeys('').manifest(stamp), JSON.stringify({ format: 1, stamp, created_at: '', instance: '', db: { key: objectKeys('').db(stamp), bytes: 1 }, rows: { contacts: 1 }, files }));
}
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'restore-safety-'));
  live = join(root, 'live');
  mkdirSync(live);
  previousDataDir = process.env.PGHL_DATA_DIR;
  process.env.PGHL_DATA_DIR = live;
  const source = join(root, 'source.db');
  const db = new DatabaseSync(source);
  db.exec('CREATE TABLE contacts (id INTEGER); INSERT INTO contacts VALUES (1)');
  db.close();
  original = readFileSync(source);
  writeFileSync(join(live, 'pghl.db'), original);
  objects = new Map();
  interrupted = undefined;
  const dbKey = objectKeys('').db(stamp);
  await put(dbKey, readFileSync(source));
  local = join(root, 'db.enc');
  writeFileSync(local, objects.get(dbKey)!);
  await put('files/a.enc', 'hello');
  await manifest();
  cfg = offsiteConfig({ PGHL_BACKUP_S3_ENDPOINT: 'https://example.test', PGHL_BACKUP_S3_BUCKET: 'b', PGHL_BACKUP_S3_ACCESS_KEY: 'a', PGHL_BACKUP_S3_SECRET_KEY: 's', PGHL_BACKUP_KEY: '11'.repeat(32) }).config!;
});
afterEach(() => { if (previousDataDir === undefined) delete process.env.PGHL_DATA_DIR; else process.env.PGHL_DATA_DIR = previousDataDir; rmSync(root, { recursive: true, force: true }); });
const run = (dir: string) => restoreSnapshot(cfg, { stamp, dir, files: true, s3: fakeS3() });
const checkPreserved = () => expect(readFileSync(join(live, 'pghl.db'))).toEqual(original);

describe('restore safety', () => {
  it('rejects the live directory, its symlink alias, and occupied directories', async () => {
    const alias = join(root, 'alias');
    symlinkSync(live, alias);
    for (const dir of [live, alias]) {
      await expect(run(dir)).rejects.toThrow();
      checkPreserved();
    }
    const occupied = join(root, 'occupied');
    mkdirSync(occupied);
    writeFileSync(join(occupied, 'keep'), 'keep');
    await expect(run(occupied)).rejects.toThrow();
    expect(readFileSync(join(occupied, 'keep'), 'utf8')).toBe('keep');
  });
  it.each(['bad key', 'corrupt archive', 'interrupted download', 'invalid SQLite'] as const)('does not publish or alter existing data after %s', async (reason) => {
    const dir = join(root, 'new');
    if (reason === 'bad key') cfg.keys = [parseBackupKey('22'.repeat(32))];
    if (reason === 'corrupt archive') {
      const k = objectKeys('').db(stamp);
      const b = Buffer.from(objects.get(k)!);
      b[b.length - 1] ^= 1;
      objects.set(k, b);
    }
    if (reason === 'interrupted download') interrupted = 'files/a.enc';
    if (reason === 'invalid SQLite') await put(objectKeys('').db(stamp), 'not a database');
    const occupied = join(root, 'occupied');
    mkdirSync(occupied);
    writeFileSync(join(occupied, 'pghl.db'), original);
    await expect(run(occupied)).rejects.toThrow();
    expect(readFileSync(join(occupied, 'pghl.db'))).toEqual(original);
    await expect(run(dir)).rejects.toThrow();
    expect(existsSync(dir)).toBe(false);
    checkPreserved();
    expect((await import('node:fs')).readdirSync(root).filter((n) => n.startsWith('restore-stage-'))).toEqual([]);
  });
  it.each(['../escape', 'pghl.db', 'pghl.db-wal', 'pghl.db-shm'])('rejects unsafe manifest path %s', async (path) => {
    await manifest([[path, 'files/a.enc', 5]]);
    await expect(run(join(root, 'new'))).rejects.toThrow();
    expect(existsSync(join(root, 'escape'))).toBe(false);
    checkPreserved();
  });
  it('publishes a verified database and files', async () => {
    const dir = join(root, 'new');
    const r = await run(dir);
    expect(r.problems).toEqual([]);
    expect(readFileSync(join(dir, 'uploads/a.txt'), 'utf8')).toBe('hello');
    expect(r.dbFile).toBe(join(dir, 'pghl.db'));
  });
  it('keeps attachments whose names match a download temporary name', async () => {
    await put('files/other.enc', 'saved');
    await manifest([['uploads/a.txt.download', 'files/other.enc', 5], ['uploads/a.txt', 'files/a.enc', 5]]);
    const dir = join(root, 'new');
    await run(dir);
    expect(readFileSync(join(dir, 'uploads/a.txt.download'), 'utf8')).toBe('saved');
    expect(readFileSync(join(dir, 'uploads/a.txt'), 'utf8')).toBe('hello');
  });
  it('local CLI refuses to overwrite the live database', () => {
    const result = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/cli/backup-restore.ts', local, '--to', live], { cwd: process.cwd(), env: { ...process.env, PGHL_BACKUP_KEY: '22'.repeat(32) }, encoding: 'utf8' });
    expect(result.status).not.toBe(0);
    checkPreserved();
  });
  it.each(['bad key', 'corrupt archive'] as const)('local CLI leaves no output after %s', (reason) => {
    const dir = join(root, 'local-new');
    if (reason === 'corrupt archive') {
      const b = readFileSync(local);
      b[b.length - 1] ^= 1;
      writeFileSync(local, b);
    }
    const result = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/cli/backup-restore.ts', local, '--to', dir], { cwd: process.cwd(), env: { ...process.env, PGHL_BACKUP_KEY: (reason === 'bad key' ? '22' : '11').repeat(32) }, encoding: 'utf8' });
    expect(result.status).not.toBe(0);
    expect(existsSync(dir)).toBe(false);
    checkPreserved();
  });
  it('local CLI publishes a verified database', () => {
    const dir = join(root, 'local-new');
    const result = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/cli/backup-restore.ts', local, '--to', dir], { cwd: process.cwd(), env: { ...process.env, PGHL_BACKUP_KEY: '11'.repeat(32) }, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(join(dir, 'pghl.db'))).toBe(true);
    checkPreserved();
  });
});
