import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as offsite from '../server/services/backup-offsite.js';
import { startTestApp } from './helpers.js';
import { S3_CREDS, startFakeS3 } from './s3-fake.js';

const fault = vi.hoisted(() => ({ directory: '', file: '', read: '' }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...fs,
    readdir: async (...args: Parameters<typeof fs.readdir>) => {
      if (args[0] === fault.directory) throw Object.assign(new Error('directory denied'), { code: 'EACCES' });
      return fs.readdir(...args);
    },
    stat: async (...args: Parameters<typeof fs.stat>) => {
      if (args[0] === fault.file) throw Object.assign(new Error('metadata read interrupted'), { code: 'EIO' });
      return fs.stat(...args);
    },
  };
});
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    createReadStream: (...args: Parameters<typeof fs.createReadStream>) => {
      const stream = fs.createReadStream(...args);
      if (args[0] === fault.read) stream.once('data', () => stream.destroy(Object.assign(new Error('file read interrupted'), { code: 'EIO' })));
      return stream;
    },
  };
});

describe('incomplete offsite backups', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let store: Awaited<ReturnType<typeof startFakeS3>>;
  let uploads: string;
  let previous: string;
  beforeEach(async () => {
    store = await startFakeS3();
    vi.stubEnv('PGHL_BACKUP_S3_ENDPOINT', store.endpoint);
    vi.stubEnv('PGHL_BACKUP_S3_BUCKET', S3_CREDS.bucket);
    vi.stubEnv('PGHL_BACKUP_S3_ACCESS_KEY', S3_CREDS.accessKey);
    vi.stubEnv('PGHL_BACKUP_S3_SECRET_KEY', S3_CREDS.secretKey);
    vi.stubEnv('PGHL_BACKUP_S3_REGION', S3_CREDS.region);
    vi.stubEnv('PGHL_BACKUP_S3_PREFIX', 'test');
    vi.stubEnv('PGHL_BACKUP_KEY', '11'.repeat(32));
    vi.stubEnv('PGHL_BACKUP_RETENTION', '1,0,0');
    t = await startTestApp();
    uploads = join(t.app.config.dataDir, 'uploads');
    mkdirSync(uploads, { recursive: true });
    writeFileSync(join(uploads, 'kept.pdf'), Buffer.alloc(150_000, 3));
    const run = await t.app.services.offsiteBackup.run();
    expect(run.status, run.error).toBe('ok');
    previous = run.stamp;
    store.log.length = 0;
  }, 60_000);
  afterEach(async () => {
    fault.directory = fault.file = fault.read = '';
    vi.restoreAllMocks();
    await t?.close();
    await store?.close();
    vi.unstubAllEnvs();
  });

  it.each(['permission denied', 'metadata error', 'interrupted read', 'failed integrity check', 'verification file missing', 'invalid verification database', 'failed manifest upload'])(
    'fails and preserves the prior snapshot after %s', async (reason) => {
      const old = new Map(store.objects);
      const file = join(uploads, 'new.pdf');
      writeFileSync(file, Buffer.alloc(150_000, 7));
      if (reason === 'permission denied') fault.directory = uploads;
      if (reason === 'metadata error') fault.file = file;
      if (reason === 'interrupted read') fault.read = join(uploads, 'kept.pdf');
      if (reason === 'failed integrity check') vi.spyOn(offsite, 'verifyDbAsync').mockResolvedValueOnce({ integrity: 'corrupt page', rows: {} });
      if (reason === 'verification file missing' || reason === 'invalid verification database') {
        const verify = offsite.verifyDbAsync;
        vi.spyOn(offsite, 'verifyDbAsync').mockImplementationOnce((snapshot, quick) => {
          if (reason === 'verification file missing') rmSync(snapshot);
          else writeFileSync(snapshot, 'invalid SQLite');
          return verify(snapshot, quick);
        });
      }
      if (reason === 'failed manifest upload') store.refuse((method, key) => method === 'PUT' && key.includes('/manifests/'));
      const run = await t.app.services.offsiteBackup.run();
      expect(run.status).toBe('failed');
      expect(run.error).toBeTruthy();
      if (reason !== 'failed manifest upload') {
        expect(store.log.some((request) => request.method === 'PUT' && /\/(db|manifests)\//.test(request.key))).toBe(false);
      }
      expect(store.log.some((request) => request.method === 'DELETE')).toBe(false);
      for (const [name, value] of old) expect(store.objects.get(name)?.body.equals(value.body)).toBe(true);
      expect(t.app.db.get('SELECT 1 FROM backup_files WHERE gone_at IS NOT NULL')).toBeUndefined();
      const config = offsite.offsiteConfig().config!;
      const restored = await offsite.restoreSnapshot(config, { files: true, dir: join(t.app.config.dataDir, 'restore-prior') });
      expect(restored.stamp).toBe(previous);
      expect(restored.problems).toEqual([]);
      expect(restored.filesChecked).toBe(1);
    }, 60_000,
  );
});
