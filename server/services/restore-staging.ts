import { lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/** Build in a private sibling directory and publish only after the callback verifies it. */
export async function stagedRestore<T>(destination: string, build: (staging: string) => Promise<T>): Promise<T> {
  const dir = resolve(destination);
  const parent = dirname(dir);
  mkdirSync(parent, { recursive: true });
  const live = resolve(process.env.PGHL_DATA_DIR ?? './data');
  const actual = join(realpathSync(parent), basename(dir));
  let liveActual = live;
  try { liveActual = realpathSync(live); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  if (dir === live || actual === liveActual) throw new Error('Wiederherstellung in den laufenden Datenordner ist nicht erlaubt');
  const inspect = () => {
    try {
      const s = lstatSync(dir);
      if (!s.isDirectory() || s.isSymbolicLink() || readdirSync(dir).length) throw new Error(`Ziel ist bereits belegt: ${dir}`);
      return { dev: s.dev, ino: s.ino };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw e;
    }
  };
  const before = inspect();
  const staging = mkdtempSync(join(parent, `restore-stage-`));
  let published = false;
  try {
    const result = await build(staging);
    const after = inspect();
    if ((!before && after) || (before && (!after || before.dev !== after.dev || before.ino !== after.ino))) throw new Error(`Ziel hat sich geändert: ${dir}`);
    renameSync(staging, dir);
    published = true;
    return result;
  } finally {
    if (!published) rmSync(staging, { recursive: true, force: true });
  }
}
