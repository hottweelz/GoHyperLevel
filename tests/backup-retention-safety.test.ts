import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { backupDir, listBackups, makeBackup, makeBackupAsync } from '../server/modules/backups.js';
import { startTestApp } from './helpers.js';

describe('local backup retention safety', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const alerts = vi.fn();
  const originalKeep = process.env.PGHL_BACKUP_KEEP;

  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
    t.app.services.opsAlert = { event: alerts };
  });

  afterAll(async () => {
    if (originalKeep === undefined) delete process.env.PGHL_BACKUP_KEEP;
    else process.env.PGHL_BACKUP_KEEP = originalKeep;
    await t?.close();
  });

  async function resetSnapshots() {
    const dir = backupDir(t.app);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const names = [
      'pghl-2026-01-01.db',
      'pghl-2026-01-02.db',
      'pghl-2026-01-03.db',
    ];
    names.forEach((name) => writeFileSync(join(dir, name), `preserve:${name}`));
    alerts.mockClear();
    return names;
  }

  const invalidValues = ['NaN', '0', '-1', 'nonnumeric', '1.5', 'Infinity', '', '9007199254740992'];

  for (const value of invalidValues) {
    for (const mode of ['sync', 'async'] as const) {
      it(`preserves all snapshots and alerts for invalid ${mode} retention ${JSON.stringify(value)}`, async () => {
        const before = await resetSnapshots();
        process.env.PGHL_BACKUP_KEEP = value;
        const at = new Date(`2026-02-01T00:00:${String(invalidValues.indexOf(value)).padStart(2, '0')}Z`);
        const created = mode === 'sync' ? makeBackup(t.app, at) : await makeBackupAsync(t.app, at);

        const names = listBackups(t.app).map((snapshot) => snapshot.name);
        expect(names).toEqual(expect.arrayContaining([...before, created]));
        expect(names).toHaveLength(before.length + 1);
        for (const name of before) expect(readFileSync(join(backupDir(t.app), name), 'utf8')).toBe(`preserve:${name}`);
        expect(alerts).toHaveBeenCalledWith(expect.objectContaining({
          key: 'backup-retention-invalid',
          severity: 'warning',
        }));
      });
    }
  }

  it('uses the same validated retention for synchronous and asynchronous backups', async () => {
    process.env.PGHL_BACKUP_KEEP = '2';
    await resetSnapshots();
    const syncName = makeBackup(t.app, new Date('2026-03-01T00:00:00Z'));
    expect(listBackups(t.app)).toHaveLength(2);
    expect(listBackups(t.app).some((snapshot) => snapshot.name === syncName)).toBe(true);

    await resetSnapshots();
    const asyncName = await makeBackupAsync(t.app, new Date('2026-04-01T00:00:00Z'));
    expect(listBackups(t.app)).toHaveLength(2);
    expect(listBackups(t.app).some((snapshot) => snapshot.name === asyncName)).toBe(true);
    expect(alerts).not.toHaveBeenCalled();
  });
});
