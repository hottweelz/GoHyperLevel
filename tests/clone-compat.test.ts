import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../vite.config';
import { cloneCompat } from '../web/src/clone';
import { newBlock } from '../web/src/pages/site/model';

const cloneCallSites = [
  ['web/src/pages/HelpdeskSettings.tsx', 1],
  ['web/src/pages/AdsConversions.tsx', 1],
  ['web/src/pages/CommunityGrowth.tsx', 1],
  ['web/src/pages/TeamInboxSettings.tsx', 2],
  ['web/src/pages/TeamCalendarEditor.tsx', 2],
  ['web/src/pages/EmailBuilder.tsx', 2],
  ['web/src/pages/CommunityMessages.tsx', 1],
  ['web/src/pages/site/model.ts', 1],
] as const;

describe('web clone compatibility', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('deep-copies JSON-shaped app data when the browser has no structuredClone', () => {
    vi.stubGlobal('structuredClone', undefined);
    const input = {
      settings: { enabled: true, fields: [{ name: 'email', required: false }] },
      style: null,
      optional: undefined,
    };

    const copy = cloneCompat(input);
    copy.settings.fields[0].required = true;

    expect(copy).not.toBe(input);
    expect(copy.settings).not.toBe(input.settings);
    expect(input.settings.fields[0].required).toBe(false);
    expect(copy.style).toBeNull();
    expect(Object.hasOwn(copy, 'optional')).toBe(true);
    expect(cloneCompat(undefined)).toBeUndefined();
  });

  it('supports the site editor block factory without structuredClone', () => {
    vi.stubGlobal('structuredClone', undefined);
    const init = { settings: { fields: [{ name: 'email', required: false }] }, style: null };

    const block = newBlock('form', init);
    block.settings.fields[0].required = true;

    expect(block.settings).not.toBe(init.settings);
    expect(init.settings.fields[0].required).toBe(false);
    expect(block).toMatchObject({ type: 'form', settings: { fields: [{ required: true }] }, style: null });
  });

  it('keeps the build targets aligned with the documented browser minimums', () => {
    const targets = ['chrome92', 'edge92', 'firefox90', 'safari15'];
    expect(config.build?.target).toEqual(targets);
    expect(readFileSync(new URL('../docs/performance.md', import.meta.url), 'utf8')).toContain(targets.join(', '));
  });

  it('routes all audited web clone call sites through the compatibility helper', () => {
    for (const [file, expectedCalls] of cloneCallSites) {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      expect(source.match(/\bcloneCompat\(/g) ?? [], file).toHaveLength(expectedCalls);
      expect(source, file).not.toMatch(/\bstructuredClone\s*\(/);
    }
  });
});
