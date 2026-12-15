import { beforeEach, describe, expect, it, vi } from 'vitest';

// Exercise the exported hook with deterministic state and effect scheduling.
const h = vi.hoisted(() => {
  let slots: any[] = [], cursor = 0, effects: Array<() => void> = [];
  return {
    reset() { slots = []; cursor = 0; effects = []; },
    render<T>(fn: () => T) {
      cursor = 0;
      const value = fn();
      const pending = effects;
      effects = [];
      pending.forEach((run) => run());
      return value;
    },
    unmount() { for (const slot of slots) slot?.cleanup?.(); },
    useState(initial?: unknown) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { value: initial };
      return [slots[i].value, (v: any) => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v; }];
    },
    useRef(value: unknown) { return slots[cursor++] ??= { current: value }; },
    useCallback(fn: unknown) { return slots[cursor++] ??= fn; },
    useEffect(fn: () => void | (() => void), deps: unknown[]) {
      const i = cursor++;
      const old = slots[i];
      if (!old || deps.length !== old.deps.length || deps.some((x, n) => !Object.is(x, old.deps[n]))) {
        effects.push(() => {
          old?.cleanup?.();
          slots[i] = { deps: [...deps], cleanup: fn() };
        });
      }
    },
  };
});
vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), useState: h.useState, useRef: h.useRef, useCallback: h.useCallback, useEffect: h.useEffect }));
vi.mock('../web/src/i18n', () => ({ serverText: (s: string) => s, useT: () => (s: string) => s }));
vi.mock('../web/src/tour/learn', () => ({ LearnLink: () => null }));
import { useLoad } from '../web/src/ui';

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

describe('useLoad request ordering', () => {
  beforeEach(() => h.reset());
  it('ignores an old filter result and does not clear the newer loading state', async () => {
    const a = deferred<string>(), b = deferred<string>();
    let filter = 'a';
    const render = () => h.render(() => useLoad(() => filter === 'a' ? a.promise : b.promise, [filter]));
    render(); filter = 'b'; render();
    a.resolve('old'); await flush();
    expect(render()).toMatchObject({ data: undefined, error: '', loading: true });
    b.resolve('new'); await flush();
    expect(render()).toMatchObject({ data: 'new', error: '', loading: false });
  });
  it('ignores old errors after a manual reload and old success after the latest success', async () => {
    const a = deferred<string>(), b = deferred<string>(), c = deferred<string>();
    let current = a;
    const render = () => h.render(() => useLoad(() => current.promise));
    render(); current = b; void render().reload();
    b.resolve('new'); await flush();
    a.reject(new Error('old failure')); await flush();
    expect(render()).toMatchObject({ data: 'new', error: '', loading: false });
    current = c; void render().reload();
    const d = deferred<string>(); current = d; void render().reload();
    d.resolve('latest'); await flush(); c.resolve('stale'); await flush();
    expect(render()).toMatchObject({ data: 'latest', error: '', loading: false });
  });
  it('invalidates pending requests on cleanup and permits a new effect setup', async () => {
    const a = deferred<string>(), b = deferred<string>();
    let current = a, filter = 1;
    const render = () => h.render(() => useLoad(() => current.promise, [filter]));
    render(); h.unmount();
    a.resolve('unmounted'); await flush();
    expect(render().data).toBeUndefined();
    current = b; filter++; render(); b.resolve('remounted'); await flush();
    expect(render()).toMatchObject({ data: 'remounted', loading: false });
  });
});
