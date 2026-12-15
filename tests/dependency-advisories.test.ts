import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Offline regression checks for the December 2026 review. Run npm audit separately for new advisories.
type Dep = { version: string; dependencies?: Record<string, string> };
function packages(lock: string) {
  return JSON.parse(readFileSync(new URL('../' + lock, import.meta.url), 'utf8')).packages as Record<string, Dep>;
}

const root = packages('package-lock.json');
const docs = packages('docs-site/package-lock.json');
function checkFloor(tree: Record<string, Dep>, name: string, fixed: string, optional = false) {
  const entries = Object.entries(tree).filter(([path]) => path.endsWith('node_modules/' + name));
  if (!optional) expect(entries.length, name).toBeGreaterThan(0);
  for (const [path, { version }] of entries) {
    expect(version, path).toMatch(/^\d+\.\d+\.\d+$/);
    const actual = version.split('.').map(Number);
    const minimum = fixed.split('.').map(Number);
    const diff = actual.findIndex((n, i) => n !== minimum[i]);
    if (diff !== -1) expect(actual[diff], path + '@' + version + ' requires ' + fixed + ' or later').toBeGreaterThan(minimum[diff]);
  }
}

describe('reviewed dependency floors', () => {
  it.each([
    ['ip-address', '10.7.4'], ['shell-quote', '1.11.0'], ['tinypool', '2.1.2'],
    ['vitest', '4.1.11'], ['@vitest/mocker', '4.1.12'], ['vite', '7.3.7'],
  ])('keeps affected %s versions out of the app lock', (name, minimum) => {
    checkFloor(root, name, minimum, name === 'tinypool');
  });
  it('updates the docs generator beyond both Astro advisories', () => {
    checkFloor(docs, 'astro', '7.4.7');
  });
  it('uses a supported Vitest worker option in the full CI suite', () => {
    const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
    expect(workflow).not.toContain('--minWorkers');
    expect(workflow).toContain('--maxWorkers=2');
  });
});
