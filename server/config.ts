import { closeSync, constants, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Config } from './core/app.js';

/** The deployment owns this immutable secret file and mounts it outside the backed-up data volume. */
export function readStagedDataKey(file: string, dataDir: string, durable = false): { key: string; dev: number; ino: number } {
  let fd: number | undefined;
  try {
    if (!isAbsolute(file)) throw new Error();
    const fromData = relative(realpathSync(dataDir), realpathSync(file));
    if (!fromData || (fromData !== '..' && !fromData.startsWith(`..${sep}`) && !isAbsolute(fromData))) {
      throw new Error('Replacement key file must be outside the data directory.');
    }
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || (typeof process.getuid === 'function' && stat.uid !== process.getuid())) {
      throw new Error('Replacement key file requires restricted owner-only permissions and ownership.');
    }
    const key = readFileSync(fd, 'utf8').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error();
    if (durable) {
      fsyncSync(fd);
      const dir = openSync(dirname(file), constants.O_RDONLY);
      try { fsyncSync(dir); } finally { closeSync(dir); }
    }
    return { key, dev: stat.dev, ino: stat.ino };
  } catch (error) {
    if (error instanceof Error && /^(Replacement key file must be outside|Replacement key file requires restricted)/.test(error.message)) throw error;
    throw new Error('Cannot read a valid restricted replacement key file from PGHL_DATA_KEY_NEXT_FILE.');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Reads settings from the environment (see .env.example). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = resolve(env.PGHL_DATA_DIR ?? './data');
  mkdirSync(dataDir, { recursive: true });
  const port = Number(env.PORT ?? env.PGHL_PORT ?? 4700);
  const secretFile = join(dataDir, 'secret');
  let secret = env.PGHL_SECRET ?? '';
  if (!secret) {
    if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'), { mode: 0o600 });
    secret = readFileSync(secretFile, 'utf8').trim();
  }
  // Key for secrets at rest (written by `npm run rotate-secret`); without it a key derived from the secret is used.
  const keyFile = join(dataDir, 'data.key');
  const dataKey = env.PGHL_DATA_KEY?.trim() || (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '') || undefined;
  const prevFile = join(dataDir, 'data.key.previous');
  const previousDataKeys = [
    ...(env.PGHL_DATA_KEY_PREVIOUS ?? '').split(','),
    ...(env.PGHL_DATA_KEY_NEXT_FILE ? [readStagedDataKey(env.PGHL_DATA_KEY_NEXT_FILE, dataDir).key] : []),
    ...(existsSync(prevFile) ? readFileSync(prevFile, 'utf8').split(/\s+/) : []),
    // Left behind by an interrupted rotation (written before the database commit).
    ...(existsSync(join(dataDir, 'data.key.next')) ? readFileSync(join(dataDir, 'data.key.next'), 'utf8').split(/\s+/) : []),
  ]
    .map((k) => k.trim())
    .filter(Boolean);
  const behindProxy = env.PGHL_BEHIND_PROXY === '1';
  return {
    port,
    host: env.PGHL_HOST ?? (behindProxy ? '0.0.0.0' : '127.0.0.1'),
    dataDir,
    dbFile: join(dataDir, 'pghl.db'),
    baseUrl: (env.PGHL_BASE_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    webDir: resolve(env.PGHL_WEB_DIR ?? './dist-web'),
    behindProxy,
    proxyHops: Math.max(1, Number(env.PGHL_PROXY_HOPS ?? 1) || 1),
    tickMs: Number(env.PGHL_TICK_MS ?? 15_000),
    secret,
    demoMode: env.PGHL_DEMO_MODE === '1',
    cloudMode: env.PGHL_CLOUD_MODE === '1',
    dataKey,
    previousDataKeys,
  };
}
