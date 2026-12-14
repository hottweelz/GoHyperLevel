import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { offsiteConfig, restoreSnapshot } from '../server/services/backup-offsite.js';
import { startTestApp } from './helpers.js';
import { S3_CREDS, startFakeS3 } from './s3-fake.js';

describe('offsite file identity', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let store: Awaited<ReturnType<typeof startFakeS3>>;
  let attachment: string;
  const fixedTime = new Date('2026-06-01T01:00:00Z');
  const save = (text: string) => {
    writeFileSync(attachment, text);
    utimesSync(attachment, fixedTime, fixedTime);
  };
  const backup = async () => {
    const run = await t.app.services.offsiteBackup.run();
    expect(run.status, run.error).toBe('ok');
    return run;
  };
  beforeEach(async () => {
    store = await startFakeS3();
    vi.stubEnv('PGHL_BACKUP_S3_ENDPOINT', store.endpoint);
    vi.stubEnv('PGHL_BACKUP_S3_BUCKET', S3_CREDS.bucket);
    vi.stubEnv('PGHL_BACKUP_S3_ACCESS_KEY', S3_CREDS.accessKey);
    vi.stubEnv('PGHL_BACKUP_S3_SECRET_KEY', S3_CREDS.secretKey);
    vi.stubEnv('PGHL_BACKUP_S3_REGION', S3_CREDS.region);
    vi.stubEnv('PGHL_BACKUP_S3_PREFIX', 'first');
    vi.stubEnv('PGHL_BACKUP_KEY', '11'.repeat(32));
    vi.stubEnv('PGHL_BACKUP_KEY_PREVIOUS', '');
    t = await startTestApp();
    mkdirSync(join(t.app.config.dataDir, 'uploads'), { recursive: true });
    attachment = join(t.app.config.dataDir, 'uploads', 'invoice.pdf');
    save('original');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() - 2 * 3600_000);
    try {
      expect((await backup()).files_uploaded).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  }, 60_000);
  afterEach(async () => {
    await t?.close();
    await store?.close();
    vi.unstubAllEnvs();
  });

  it.each(['key retirement', 'bucket change', 'prefix change', 'same-size edit with preserved mtime', 'lost remote object'])(
    'fully restores attachments after %s', async (change) => {
      const oldConfig = offsiteConfig().config!;
      const oldStamp = t.app.db.get<{ stamp: string }>("SELECT stamp FROM backup_runs WHERE status = 'ok'")!.stamp;
      const originalKey = store.keys('first/files/')[0];
      const original = store.objects.get(originalKey)!.body;
      if (change === 'key retirement') vi.stubEnv('PGHL_BACKUP_KEY', '22'.repeat(32));
      if (change === 'bucket change') {
        await store.close();
        store = await startFakeS3({ bucket: 'new-bucket' });
        vi.stubEnv('PGHL_BACKUP_S3_BUCKET', 'new-bucket');
        vi.stubEnv('PGHL_BACKUP_S3_ENDPOINT', store.endpoint);
      }
      if (change === 'prefix change') vi.stubEnv('PGHL_BACKUP_S3_PREFIX', 'second');
      if (change === 'same-size edit with preserved mtime') save('modified');
      if (change === 'lost remote object') store.objects.delete(originalKey);
      const next = await backup();
      const dir = join(t.app.config.dataDir, 'restore-full');
      const restored = await restoreSnapshot(offsiteConfig().config!, { dir, files: true });
      expect(restored.problems).toEqual([]);
      expect(restored.filesChecked).toBe(1);
      expect(restored.integrity).toBe('ok');
      expect(readFileSync(join(dir, 'uploads', 'invoice.pdf'))).toEqual(readFileSync(attachment));
      expect(next.files_uploaded).toBe(1);
      if (change === 'key retirement') {
        expect(store.objects.get(originalKey)!.body).toEqual(original);
        const older = join(t.app.config.dataDir, 'restore-older');
        await restoreSnapshot(oldConfig, { stamp: oldStamp, dir: older, files: true });
        expect(readFileSync(join(older, 'uploads/invoice.pdf'), 'utf8')).toBe('original');
      }
      expect((await backup()).files_uploaded).toBe(0);
    }, 60_000,
  );
});
