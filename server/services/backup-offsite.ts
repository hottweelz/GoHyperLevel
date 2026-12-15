import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { backupKeys, decryptFile, encryptFile, type BackupKey } from './backup-crypto.js';
import { parseRetention, type Retention } from './backup-retention.js';
import { S3Client, type S3Config } from './s3-lite.js';
import { stagedRestore } from './restore-staging.js';

/**
 * Off-site backups: the pieces both the app (modules/offsite-backup.ts) and the restore command (cli/backup-restore.ts) use –
 * the configuration from the environment, the object layout in the bucket, the manifest, walking the upload folders and
 * restoring a snapshot into a folder with its check. No App here: the restore runs while the server is stopped.
 *
 * Bucket layout (under PGHL_BACKUP_S3_PREFIX):
 *   db/<stamp>.db.gz.enc          the database (VACUUM INTO copy, gzip, AES-256-GCM)
 *   manifests/<stamp>.json.enc    what belongs to the snapshot: database object, row counts, every file with its object
 *   files/<hash>.enc              one object per file version of the upload folders (uploaded once, kept while a snapshot needs it)
 */

export interface OffsiteConfig {
  s3: S3Config;
  prefix: string;
  keys: BackupKey[];
  intervalMin: number;
  retention: Retention;
  files: boolean;
  pingUrl: string;
}

const REQUIRED = ['PGHL_BACKUP_S3_ENDPOINT', 'PGHL_BACKUP_S3_BUCKET', 'PGHL_BACKUP_S3_ACCESS_KEY', 'PGHL_BACKUP_S3_SECRET_KEY', 'PGHL_BACKUP_KEY'] as const;

/** Reads the environment. `config` is set only when everything needed is there; `error` explains a half-done setup. */
export function offsiteConfig(env: NodeJS.ProcessEnv = process.env): { config?: OffsiteConfig; missing: string[]; error?: string } {
  const missing = REQUIRED.filter((k) => !String(env[k] ?? '').trim());
  if (missing.length === REQUIRED.length) return { missing };
  if (missing.length) return { missing, error: `Off-site-Backup unvollständig eingerichtet – es fehlt: ${missing.join(', ')}` };
  let keys: BackupKey[];
  try {
    keys = backupKeys(env);
  } catch (e) {
    return { missing: [], error: (e as Error).message };
  }
  const endpoint = String(env.PGHL_BACKUP_S3_ENDPOINT).trim();
  if (!/^https?:\/\/[^/\s]+/i.test(endpoint)) return { missing: [], error: 'PGHL_BACKUP_S3_ENDPOINT: bitte als Adresse mit https:// angeben' };
  const prefix = String(env.PGHL_BACKUP_S3_PREFIX ?? '').trim().replace(/^\/+/, '');
  const interval = Number(env.PGHL_BACKUP_INTERVAL_MIN ?? 60);
  return {
    missing: [],
    config: {
      s3: {
        endpoint,
        bucket: String(env.PGHL_BACKUP_S3_BUCKET).trim(),
        region: String(env.PGHL_BACKUP_S3_REGION ?? '').trim() || 'us-east-1',
        accessKey: String(env.PGHL_BACKUP_S3_ACCESS_KEY).trim(),
        secretKey: String(env.PGHL_BACKUP_S3_SECRET_KEY).trim(),
        pathStyle: env.PGHL_BACKUP_S3_PATH_STYLE !== '0',
      },
      prefix: prefix && !prefix.endsWith('/') ? `${prefix}/` : prefix,
      keys,
      intervalMin: Number.isFinite(interval) && interval >= 5 ? Math.min(interval, 24 * 60) : 60,
      retention: parseRetention(env.PGHL_BACKUP_RETENTION),
      files: env.PGHL_BACKUP_FILES !== '0',
      pingUrl: String(env.PGHL_BACKUP_PING_URL ?? '').trim(),
    },
  };
}

export const objectKeys = (prefix: string) => ({
  db: (stamp: string) => `${prefix}db/${stamp}.db.gz.enc`,
  manifest: (stamp: string) => `${prefix}manifests/${stamp}.json.enc`,
  file: (hash: string) => `${prefix}files/${hash}.enc`,
  dbPrefix: `${prefix}db/`,
  stampOf: (key: string) => /([0-9T:-]+Z)\.db\.gz\.enc$/.exec(key)?.[1],
});

export interface Manifest {
  format: 1;
  stamp: string;
  created_at: string;
  instance: string;
  db: { key: string; bytes: number };
  rows: Record<string, number>;
  /** [relative path (forward slashes), object key, size] */
  files: [string, string, number][];
}

/** A credential change does not move the objects. A storage or prefix change does. */
export const backupDestination = (c: OffsiteConfig) => createHash('sha256')
  .update(JSON.stringify([c.s3.endpoint, c.s3.region, c.s3.bucket, c.prefix])).digest('hex');

/** Version object names so existing manifests keep pointing at their original ciphertext. */
export const fileHash = (destination: string, keyId: string, rel: string, digest: string) =>
  createHash('sha256').update(JSON.stringify([destination, keyId, rel, digest])).digest('hex');

/** Top-level folders of the data folder that are no upload folders: backups, our own temp folders, restores. */
const SKIP_TOP = /^(backups|offsite-tmp|restore-.*|tmp|\.tmp)$/;

/** Every file in the upload folders (all sub-folders of the data folder but backups and temp; never the database or the keys at the top). */
export async function* walkFiles(dataDir: string): AsyncGenerator<{ rel: string; abs: string; size: number }> {
  const top = await readdir(dataDir, { withFileTypes: true });
  const stack = top.filter((d) => d.isDirectory() && !SKIP_TOP.test(d.name)).map((d) => join(dataDir, d.name));
  let n = 0;
  while (stack.length) {
    const dir = stack.pop()!;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const abs = join(dir, e.name);
      if (e.isDirectory()) stack.push(abs);
      else if (e.isFile()) {
        const s = await stat(abs);
        yield { rel: relative(dataDir, abs).split(sep).join('/'), abs, size: s.size };
        // Let requests through now and then on a big tree.
        if (++n % 200 === 0) await new Promise<void>((r) => setImmediate(r));
      }
    }
  }
}

/** Tables counted at backup time and compared by the restore test. */
export const COUNTED = ['locations', 'users', 'contacts', 'opportunities', 'messages', 'conversations', 'tasks', 'invoices', 'appointments', 'funnels'];

/** Integrity and row counts of a database file (opened read-only). */
export function verifyDb(file: string, quick = false): { integrity: string; rows: Record<string, number> } {
  return checkDatabase(DatabaseSync, file, quick, COUNTED);
}

// Keep this function self-contained: the worker executes the same compiled function as the CLI.
function checkDatabase(Database: typeof DatabaseSync, file: string, quick: boolean, counted: string[]): ReturnType<typeof verifyDb> {
  const db = new Database(file, { readOnly: true });
  try {
    const integrity = String((db.prepare(quick ? 'PRAGMA quick_check' : 'PRAGMA integrity_check').get() as Record<string, unknown> | undefined)?.[quick ? 'quick_check' : 'integrity_check'] ?? '');
    const rows: Record<string, number> = {};
    // Optional modules can be absent. A read error in an installed table must fail verification.
    const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map((r) => r.name));
    for (const t of counted) {
      if (tables.has(t)) rows[t] = Number(db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get()!.n);
    }
    return { integrity, rows };
  } finally {
    db.close();
  }
}

/** The server checks immutable snapshot files off-thread; the stopped-server CLI can still use verifyDb. */
export function verifyDbAsync(file: string, quick = false): Promise<ReturnType<typeof verifyDb>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(`
      (async () => {
      const { parentPort, workerData } = await import('node:worker_threads');
      const { DatabaseSync } = await import('node:sqlite');
      try {
        const result = (${checkDatabase.toString()})(DatabaseSync, workerData.file, workerData.quick, workerData.counted);
        parentPort.postMessage({ result });
      } catch (error) {
        parentPort.postMessage({ error: {
          message: error.message, name: error.name, stack: error.stack,
          code: error.code, errcode: error.errcode, errstr: error.errstr,
        } });
      }
      })();
    `, { eval: true, workerData: { file, quick, counted: COUNTED } });
    let received = false;
    worker.once('message', (message: { result?: ReturnType<typeof verifyDb>; error?: { message: string; name: string; stack?: string; code?: string; errcode?: number; errstr?: string } }) => {
      received = true;
      if (message.error) reject(Object.assign(new Error(message.error.message), message.error));
      else if (message.result) resolve(message.result);
      else reject(new Error('Database verification worker returned no result'));
    });
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (!received) reject(new Error(`Database verification worker exited with ${code} before returning a result`));
    });
  });
}

/** Encrypts and uploads one local file; returns the bytes sent. */
export async function uploadEncrypted(s3: S3Client, key: string, src: string, tmpDir: string, k: BackupKey, gzip: boolean, sourceSha256?: string): Promise<number> {
  mkdirSync(tmpDir, { recursive: true });
  const tmp = join(tmpDir, `${createHash('sha1').update(key).digest('hex')}.enc`);
  try {
    const { bytes, sha256 } = await encryptFile(src, tmp, k, { gzip, sourceSha256 });
    await s3.putFile(key, tmp, bytes, sha256);
    return bytes;
  } finally {
    rmSync(tmp, { force: true });
  }
}

/** Downloads and decrypts one object into `dst`. */
export async function downloadDecrypted(s3: S3Client, key: string, dst: string, keys: BackupKey[]): Promise<void> {
  mkdirSync(dirname(dst), { recursive: true });
  // A real attachment can itself be named e.g. invoice.pdf.download.
  const scratch = mkdtempSync(join(dirname(dst), '.download-'));
  const tmp = join(scratch, 'object');
  try {
    await s3.getToFile(key, tmp);
    await decryptFile(tmp, dst, keys);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function readManifest(s3: S3Client, cfg: OffsiteConfig, stamp: string, tmpDir: string): Promise<Manifest> {
  const out = join(tmpDir, `manifest-${stamp}.json`);
  await downloadDecrypted(s3, objectKeys(cfg.prefix).manifest(stamp), out, cfg.keys);
  try {
    return JSON.parse(readFileSync(out, 'utf8')) as Manifest;
  } finally {
    rmSync(out, { force: true });
  }
}

export async function writeManifest(s3: S3Client, cfg: OffsiteConfig, m: Manifest, tmpDir: string): Promise<void> {
  mkdirSync(tmpDir, { recursive: true });
  const plain = join(tmpDir, `manifest-${m.stamp}.json`);
  writeFileSync(plain, JSON.stringify(m), { mode: 0o600 });
  try {
    await uploadEncrypted(s3, objectKeys(cfg.prefix).manifest(m.stamp), plain, tmpDir, cfg.keys[0], true);
  } finally {
    rmSync(plain, { force: true });
  }
}

/** Snapshots in the bucket, newest first. */
export async function listSnapshots(s3: S3Client, cfg: OffsiteConfig): Promise<{ stamp: string; key: string; size: number }[]> {
  const k = objectKeys(cfg.prefix);
  // The manifest is published last. Ignore a database left behind by an interrupted upload.
  const manifests = new Set((await s3.list(`${cfg.prefix}manifests/`)).map((o) => o.key));
  return (await s3.list(k.dbPrefix))
    .map((o) => ({ stamp: k.stampOf(o.key) ?? '', key: o.key, size: o.size }))
    .filter((o) => o.stamp && o.key === k.db(o.stamp) && manifests.has(k.manifest(o.stamp)))
    .sort((a, b) => b.stamp.localeCompare(a.stamp));
}

export interface RestoreResult {
  stamp: string;
  dir: string;
  dbFile: string;
  integrity: string;
  rows: Record<string, number>;
  expectedRows?: Record<string, number>;
  rowsMatch?: boolean;
  files: number;
  filesChecked: number;
  problems: string[];
}

/**
 * Restores a snapshot from the bucket into `dir` (`pghl.db` plus, with `files`, the upload folders) and checks it: SQLite's
 * integrity check, the row counts against the manifest, and every restored file's size. `sampleFiles` restores only that many
 * files (the monthly restore test); `files: false` only the database.
 */
export async function restoreSnapshot(cfg: OffsiteConfig, o: { stamp?: string; dir: string; files?: boolean; sampleFiles?: number; s3?: S3Client }): Promise<RestoreResult> {
  const s3 = o.s3 ?? new S3Client(cfg.s3);
  const stamp = o.stamp && o.stamp !== 'latest' ? o.stamp : (await listSnapshots(s3, cfg))[0]?.stamp;
  if (!stamp) throw new Error('Im Bucket liegt noch keine Sicherung');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/.test(stamp)) throw new Error('Ungültiger Zeitstempel');
  return stagedRestore(o.dir, async (staging) => {
    const manifest = await readManifest(s3, cfg, stamp, staging);
    if (!manifest || manifest.format !== 1 || manifest.stamp !== stamp || !manifest.db || manifest.db.key !== objectKeys(cfg.prefix).db(stamp) ||
        !Number.isSafeInteger(manifest.db.bytes) || manifest.db.bytes < 0 || !manifest.rows || typeof manifest.rows !== 'object' || Array.isArray(manifest.rows) ||
        Object.entries(manifest.rows).some(([name, n]) => !COUNTED.includes(name) || !Number.isSafeInteger(n) || n < 0) || !Array.isArray(manifest.files)) {
      throw new Error('Ungültiges Manifest');
    }
    const seen = new Set<string>();
    for (const item of manifest.files) {
      if (!Array.isArray(item) || item.length !== 3) throw new Error('Ungültige Datei im Manifest');
      const [rel, key, size] = item;
      if (typeof rel !== 'string' || rel.includes('\\') || rel.includes('\0') || rel.split('/').length < 2 || rel.split('/').some((p) => !p || p === '.' || p === '..') ||
          typeof key !== 'string' || !key || !Number.isSafeInteger(size) || size < 0 || seen.has(rel)) throw new Error(`Ungültiger Pfad oder Datei im Manifest: ${rel}`);
      seen.add(rel);
    }
    const stagedDb = join(staging, 'pghl.db');
    await downloadDecrypted(s3, manifest.db.key, stagedDb, cfg.keys);
    const { integrity, rows } = await verifyDbAsync(stagedDb);
    if (integrity !== 'ok') throw new Error(`integrity_check: ${integrity.slice(0, 300)}`);
    const diff = Object.entries(manifest.rows).filter(([t, n]) => rows[t] !== n);
    if (diff.length) throw new Error(`Zeilen stimmen nicht: ${diff.map(([t, n]) => `${t} ${rows[t] ?? '–'} statt ${n}`).join(', ')}`);
    let filesChecked = 0;
    const list = manifest.files;
    const wanted = o.files ? list : o.sampleFiles ? pickSample(list, o.sampleFiles) : [];
    for (const [rel, key, size] of wanted) {
      const dst = join(staging, ...rel.split('/'));
      if (existsSync(dst)) throw new Error(`Doppelter Dateipfad im Manifest: ${rel}`);
      await downloadDecrypted(s3, key, dst, cfg.keys);
      const got = (await stat(dst)).size;
      if (got !== size) throw new Error(`${rel}: ${got} statt ${size} Bytes`);
      filesChecked++;
    }
    if (!o.files) for (const [rel] of wanted) rmSync(join(staging, ...rel.split('/')), { force: true });
    return { stamp, dir: o.dir, dbFile: join(o.dir, 'pghl.db'), integrity, rows, expectedRows: manifest.rows, rowsMatch: true, files: list.length, filesChecked, problems: [] };
  });
}

function pickSample<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  const out: T[] = [];
  const step = list.length / n;
  for (let i = 0; i < n; i++) out.push(list[Math.floor(i * step)]);
  return out;
}

/** healthchecks.io-style ping: GET <url> on success, <url>/fail on failure. Never throws. */
export async function ping(url: string, ok: boolean, fetcher: typeof fetch = fetch): Promise<void> {
  if (!url) return;
  try {
    await fetcher(ok ? url : `${url.replace(/\/$/, '')}/fail`, { method: 'GET', signal: AbortSignal.timeout(10_000) });
  } catch {
    /* the monitor notices the missing ping itself */
  }
}
