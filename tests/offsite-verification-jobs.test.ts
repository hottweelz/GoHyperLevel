import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { startTestApp } from './helpers.js';
import { S3_CREDS, startFakeS3 } from './s3-fake.js';

it('runs snapshot and scheduled restore checks outside the HTTP SQLite thread', async () => {
  const store = await startFakeS3();
  for (const [name, value] of Object.entries({
    PGHL_BACKUP_S3_ENDPOINT: store.endpoint,
    PGHL_BACKUP_S3_BUCKET: S3_CREDS.bucket,
    PGHL_BACKUP_S3_REGION: S3_CREDS.region,
    PGHL_BACKUP_S3_ACCESS_KEY: S3_CREDS.accessKey,
    PGHL_BACKUP_S3_SECRET_KEY: S3_CREDS.secretKey,
    PGHL_BACKUP_KEY: '11'.repeat(32),
    PGHL_BACKUP_FILES: '0',
  })) vi.stubEnv(name, value);
  let test: Awaited<ReturnType<typeof startTestApp>> | undefined;
  try {
    test = await startTestApp();
    await test.setup();
    await test.api.post('/api/contacts', { first_name: 'Fictional verification contact' });
    const prepare = DatabaseSync.prototype.prepare;
    const calls: string[] = [];
    // Worker connections have their own prototype. A server-thread check must fail this test.
    vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (this: DatabaseSync, sql: string) {
      if (/^PRAGMA (quick_check|integrity_check)$/.test(sql)) {
        calls.push(sql);
        throw new Error('SQLite verification blocked the HTTP thread');
      }
      return prepare.call(this, sql);
    });
    const backup = await test.app.services.offsiteBackup.run();
    expect(backup.status, backup.error).toBe('ok');
    expect(JSON.parse(backup.detail).rows.contacts).toBe(1);
    const restored = await test.app.services.offsiteBackup.restoreTest();
    expect(restored.status, restored.error).toBe('ok');
    expect(JSON.parse(restored.detail)).toMatchObject({ integrity: 'ok', rows: { contacts: 1 }, expected: { contacts: 1 } });
    expect(calls).toEqual([]);
  } finally {
    vi.restoreAllMocks();
    await test?.close();
    await store.close();
    vi.unstubAllEnvs();
  }
}, 60_000);
