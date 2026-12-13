import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { selectCurrencyLocation, setLocationCurrencies } from '../web/src/i18n/currency';

let dealAmounts: typeof import('../web/src/pages/Dashboard').dealAmounts;
let ViewBody: typeof import('../web/src/boards/views').ViewBody;
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal('React', React);
  ({ dealAmounts } = await import('../web/src/pages/Dashboard'));
  ({ ViewBody } = await import('../web/src/boards/views'));
  setLocationCurrencies([{ id: 'us', currency: 'USD' }]);
  selectCurrencyLocation('us');
});

describe('dashboard and board deal currencies', () => {
  it('shows every deal currency and retains the legacy zero and single-currency paths', () => {
    expect(dealAmounts([{ currency: 'USD', value: 100 }, { currency: 'EUR', value: 200 }], 100)).toMatch(/\$/);
    expect(dealAmounts([{ currency: 'USD', value: 100 }, { currency: 'EUR', value: 200 }], 100)).toMatch(/€/);
    expect(dealAmounts([{ currency: 'EUR', value: 200 }], 0)).toMatch(/€/);
    expect(dealAmounts(undefined, 100, 'USD')).toMatch(/\$/);
    expect(dealAmounts([], 0, 'USD')).toMatch(/\$/);
  });
  it('shows each board sum and retains the legacy sum', () => {
    const render = (column: any) => renderToStaticMarkup(React.createElement(ViewBody, { view: { kind: 'kanban', columns: [column] }, title: 'Deals', height: 200 }));
    const column = { id: 'a', title: 'Open', count: 2, cards: [] };
    const mixed = render({ ...column, sums_by_currency: [{ currency: 'USD', value: 100 }, { currency: 'EUR', value: 200 }] });
    expect(mixed).toMatch(/\$/); expect(mixed).toMatch(/€/); expect(mixed).toContain('100'); expect(mixed).toContain('200');
    expect(render({ ...column, sums_by_currency: [{ currency: 'EUR', value: 200 }] })).toMatch(/€/);
    expect(render({ ...column, sum: 100 })).toMatch(/\$/);
  });
});

describe('built-in pipeline display labels', () => {
  it('translates only the complete default signature without changing stored data', async () => {
    const { displayPipeline } = await import('../web/src/pipeline-labels');
    const { setLocale } = await import('../web/src/i18n');
    const pipeline = { name: 'Vertrieb', stages: ['Neuer Lead', 'Kontaktiert', 'Termin gebucht', 'Angebot', 'Gewonnen'].map((name, i) => ({ id: String(i), name })) };
    await setLocale('en', { remember: false });
    try {
      const shown = displayPipeline(pipeline);
      expect(shown.name).toBe('Sales');
      expect(shown.stages.map((s) => s.name)).toEqual(['New lead', 'Contacted', 'Appointment booked', 'Quote', 'Won']);
      expect(shown.stages.map((s) => s.id)).toEqual(['0', '1', '2', '3', '4']);
      expect(pipeline.name).toBe('Vertrieb');
      expect(pipeline.stages[0].name).toBe('Neuer Lead');
      const custom = { ...pipeline, stages: pipeline.stages.map((s, i) => i === 2 ? { ...s, name: 'Custom' } : s) };
      expect(displayPipeline(custom)).toBe(custom);
      const customName = { ...pipeline, name: 'Custom' };
      expect(displayPipeline(customName)).toBe(customName);
      await setLocale('de', { remember: false });
      expect(displayPipeline(pipeline)).toBe(pipeline);
    } finally {
      await setLocale('de', { remember: false });
    }
  });
});
