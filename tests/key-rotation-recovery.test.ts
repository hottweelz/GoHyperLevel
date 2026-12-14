import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../server/config.js';
import { openWith, sealWith } from '../server/core/secrets.js';
import { rotateDataKey } from '../server/services/key-rotation.js';

const dirs: string[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'pghl-key-recovery-'));
  dirs.push(root);
  const dataDir = join(root, 'data');
  const oldKey = randomBytes(32).toString('hex');
  const newKey = randomBytes(32).toString('hex');
  const keyFile = join(root, 'replacement.key');
  const env = { PGHL_DATA_DIR: dataDir, PGHL_SECRET: 'disposable-signing-secret', PGHL_DATA_KEY: oldKey };
  const cfg = loadConfig(env);
  writeFileSync(keyFile, `${newKey}\n`, { mode: 0o600 });
  const db = new DatabaseSync(cfg.dbFile);
  db.exec('CREATE TABLE credentials (value TEXT)');
  const oldSealed = sealWith(cfg, 'disposable-credential');
  db.prepare('INSERT INTO credentials VALUES (?)').run(oldSealed);
  db.close();
  return { root, dataDir, oldKey, newKey, keyFile, env, cfg, oldSealed };
}
function stored(dbFile: string) {
  const db = new DatabaseSync(dbFile);
  try { return (db.prepare('SELECT value FROM credentials').get() as { value: string }).value; }
  finally { db.close(); }
}
function options(f: ReturnType<typeof fixture>) {
  return { dataDir: f.dataDir, dbFile: f.cfg.dbFile, secret: f.cfg.secret, dataKey: f.oldKey, keysFromEnv: true, newKeyFile: f.keyFile };
}
function noKeyOutput(output: string, f: ReturnType<typeof fixture>) {
  expect(output.includes(f.oldKey) || output.includes(f.newKey)).toBe(false);
}

describe('recoverable environment-backed data key rotation', () => {
  it('requires a pre-provisioned replacement before changing stored ciphertext', () => {
    const f = fixture();
    expect(() => rotateDataKey({ ...options(f), newKeyFile: undefined })).toThrow(/PGHL_DATA_KEY_NEXT_FILE|replacement key file/);
    expect(stored(f.cfg.dbFile) === f.oldSealed).toBe(true);
  });

  it('loads the protected external replacement as fallback while retaining the active and previous keys', () => {
    const f = fixture();
    const prior = randomBytes(32).toString('hex');
    const cfg = loadConfig({ ...f.env, PGHL_DATA_KEY_PREVIOUS: prior, PGHL_DATA_KEY_NEXT_FILE: f.keyFile });
    expect(openWith(cfg, sealWith({ secret: cfg.secret, dataKey: f.newKey }, 'staged'))).toBe('staged');
    expect(openWith(cfg, f.oldSealed)).toBe('disposable-credential');
    expect(openWith(cfg, sealWith({ secret: cfg.secret, dataKey: prior }, 'prior'))).toBe('prior');
  });

  it('rejects a replacement in the data volume or readable by other users', () => {
    const f = fixture();
    chmodSync(f.keyFile, 0o644);
    expect(() => rotateDataKey(options(f))).toThrow(/restricted|permissions/);
    const inside = join(f.dataDir, 'replacement.key');
    writeFileSync(inside, `${f.newKey}\n`, { mode: 0o600 });
    expect(() => rotateDataKey({ ...options(f), newKeyFile: inside })).toThrow(/outside/);
    chmodSync(f.keyFile, 0o600);
    const linked = join(f.root, 'linked.key');
    symlinkSync(f.keyFile, linked);
    expect(() => rotateDataKey({ ...options(f), newKeyFile: linked })).toThrow(/restricted/);
    expect(stored(f.cfg.dbFile) === f.oldSealed).toBe(true);
  });

  it('rolls back if the replacement changes before COMMIT', () => {
    const f = fixture();
    const exec = DatabaseSync.prototype.exec;
    vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      const result = exec.call(this, sql);
      if (sql === 'BEGIN IMMEDIATE') writeFileSync(f.keyFile, `${randomBytes(32).toString('hex')}\n`);
      return result;
    });
    expect(() => rotateDataKey(options(f))).toThrow(/changed/);
    expect(stored(f.cfg.dbFile) === f.oldSealed).toBe(true);
  });

  it('rolls back if the recoverable replacement disappears before COMMIT', () => {
    const f = fixture();
    const exec = DatabaseSync.prototype.exec;
    vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql: string) {
      const result = exec.call(this, sql);
      if (sql === 'BEGIN IMMEDIATE') rmSync(f.keyFile);
      return result;
    });
    expect(() => rotateDataKey(options(f))).toThrow();
    expect(stored(f.cfg.dbFile) === f.oldSealed).toBe(true);
  });

  for (const point of ['before', 'after']) {
    it(`recovers after SIGKILL ${point} the actual SQLite COMMIT without key output`, () => {
      const f = fixture();
      const harness = join(f.root, 'interrupt.mjs');
      writeFileSync(harness, `
        import { DatabaseSync } from 'node:sqlite';
        import { loadConfig } from ${JSON.stringify(resolve('server/config.ts'))};
        import { rotateDataKey } from ${JSON.stringify(resolve('server/services/key-rotation.ts'))};
        const exec = DatabaseSync.prototype.exec;
        DatabaseSync.prototype.exec = function(sql) {
          if (sql === 'COMMIT' && process.env.INTERRUPT === 'before') process.kill(process.pid, 'SIGKILL');
          const result = exec.call(this, sql);
          if (sql === 'COMMIT' && process.env.INTERRUPT === 'after') process.kill(process.pid, 'SIGKILL');
          return result;
        };
        const cfg = loadConfig();
        rotateDataKey({ ...cfg, keysFromEnv: true, newKeyFile: process.env.PGHL_DATA_KEY_NEXT_FILE });
      `);
      const child = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', harness], { env: { ...process.env, ...f.env, PGHL_DATA_KEY_NEXT_FILE: f.keyFile, INTERRUPT: point }, encoding: 'utf8' });
      noKeyOutput(child.stdout + child.stderr, f);
      expect(child.signal).toBe('SIGKILL');
      const cfg = loadConfig({ ...f.env, PGHL_DATA_KEY_NEXT_FILE: f.keyFile });
      const ciphertext = stored(cfg.dbFile);
      expect(ciphertext === f.oldSealed).toBe(point === 'before');
      expect(openWith(cfg, ciphertext)).toBe('disposable-credential');
      expect(openWith(cfg, f.oldSealed)).toBe('disposable-credential');
      expect(openWith(cfg, sealWith({ secret: cfg.secret, dataKey: f.newKey }, 'staged'))).toBe('staged');
      expect(['data.key', 'data.key.next', 'data.key.previous'].some((name) => existsSync(join(f.dataDir, name)))).toBe(false);
    });
  }

  it('uses the provisioned key, keeps the data volume free of env keys, and blocks an unresolved repeat', () => {
    const f = fixture();
    const r = rotateDataKey(options(f));
    expect(r.newKey === f.newKey).toBe(true);
    expect(r.wroteKeyFile).toBe(false);
    const cfg = loadConfig({ ...f.env, PGHL_DATA_KEY_NEXT_FILE: f.keyFile });
    expect(openWith(cfg, stored(cfg.dbFile))).toBe('disposable-credential');
    expect(() => rotateDataKey(options(f))).toThrow(/already|promote|activate/);
    expect(['data.key', 'data.key.next', 'data.key.previous'].some((name) => existsSync(join(f.dataDir, name)))).toBe(false);
  });

  it('keeps dry run read-only without provisioning and preserves file-backed key rotation', () => {
    const f = fixture();
    const dry = rotateDataKey({ ...options(f), newKeyFile: undefined, dryRun: true });
    expect(dry.values).toBe(1);
    expect(stored(f.cfg.dbFile) === f.oldSealed).toBe(true);
    const rotated = rotateDataKey({ ...options(f), keysFromEnv: false, newKeyFile: undefined });
    const cfg = loadConfig({ PGHL_DATA_DIR: f.dataDir, PGHL_SECRET: f.cfg.secret });
    expect(rotated.wroteKeyFile).toBe(true);
    expect(openWith(cfg, stored(cfg.dbFile))).toBe('disposable-credential');
    expect(openWith(cfg, f.oldSealed)).toBe('disposable-credential');
  });

  it('CLI never prints active or replacement keys on success, failure, or dry run', () => {
    const f = fixture();
    for (const args of [[], ['--dry-run'], ['--key-file=' + f.keyFile]]) {
      const child = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/cli/rotate-secret.ts', ...args], { env: { ...process.env, ...f.env, PGHL_DATA_KEY_NEXT_FILE: args.length ? f.keyFile : '' }, encoding: 'utf8' });
      noKeyOutput(child.stdout + child.stderr, f);
      expect(child.status).toBe(args.length ? 0 : 1);
    }
  });

  it('CLI rejects raw key arguments without echoing them or changing data', () => {
    const f = fixture();
    const child = spawnSync(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/cli/rotate-secret.ts', '--key=' + f.newKey], { env: { ...process.env, ...f.env }, encoding: 'utf8' });
    noKeyOutput(child.stdout + child.stderr, f);
    expect(child.status).toBe(1);
    expect(stored(f.cfg.dbFile) === f.oldSealed).toBe(true);
  });
});
