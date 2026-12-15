import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { processRun, startWorkflow } from '../server/services/workflow-engine.js';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => { t = await startTestApp(); await t.setup(); });
afterAll(async () => { await t.close(); });

describe('workflow cancellation during an action', () => {
  for (const outcome of ['success', 'wait', 'error'] as const) {
    it(`keeps a stopped run stopped after the action returns ${outcome}`, async () => {
      let entered!: () => void;
      let release!: () => void;
      const started = new Promise<void>((resolve) => { entered = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let subsequent = 0;
      t.app.services.workflowActions = {
        ...t.app.services.workflowActions,
        cancellation_deferred: async () => {
          entered();
          await gate;
          if (outcome === 'error') throw new Error('deferred failure');
          return outcome === 'wait' ? { wait_until: new Date(Date.now() + 60_000).toISOString() } : 'done';
        },
        cancellation_next: async () => { subsequent++; return 'done'; },
      };
      const c = (await t.api.post('/api/contacts', { first_name: 'Stop', email: `${outcome}@example.com` })).data;
      const wf = (await t.api.post('/api/workflows', { name: 'Cancel', trigger: { type: 'manual', config: {} }, steps: [{ type: 'cancellation_deferred' }, { type: 'cancellation_next' }], settings: { stop_on_error: true } })).data;
      expect((await t.api.patch(`/api/workflows/${wf.id}`, { status: 'active' })).status).toBe(200);
      const row = t.app.db.get<any>('SELECT * FROM workflows WHERE id = ?', wf.id)!;
      const runId = startWorkflow(t.app, { ...row, steps: JSON.parse(row.steps), trigger: JSON.parse(row.trigger), settings: JSON.parse(row.settings) }, c.id)!;
      const processing = processRun(t.app, runId);
      try {
        await started;
        expect((await t.api.post(`/api/workflow-runs/${runId}/stop`, {})).status).toBe(200);
      } finally {
        release();
        await processing;
      }
      expect.soft(subsequent).toBe(0);
      expect(t.app.db.get<any>('SELECT status FROM workflow_runs WHERE id = ?', runId)!.status).toBe('stopped');
    });
  }
});
