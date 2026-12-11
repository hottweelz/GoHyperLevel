import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';

it('exits cleanly on SIGTERM with a browser presence stream open', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'pghl-shutdown-'));
  const child = spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/index.ts'], {
    env: { PATH: process.env.PATH, PGHL_HOST: '127.0.0.1', PGHL_PORT: '0', PGHL_DATA_DIR: dataDir, PGHL_TICK_MS: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exit = once(child, 'exit');
  const watchdog = setTimeout(() => child.kill('SIGKILL'), 40_000);
  let errors = '';
  child.stderr.on('data', (chunk) => { errors += chunk; });
  try {
    let output = '';
    for await (const chunk of child.stdout.iterator({ destroyOnReturn: false })) {
      output += chunk;
      if (output.includes('127.0.0.1:')) break;
    }
    const url = output.match(/127\.0\.0\.1:\d+/)?.[0];
    expect(url, errors).toBeTruthy();
    const base = 'http://' + url;
    const setup = await fetch(base + '/api/auth/setup', {
      method: 'POST',
      headers: { 'x-pghl': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'demo@example.test', password: 'shutdown-fixture', name: 'Demo', locationName: 'Test' }),
    });
    expect(setup.status).toBe(200);
    const headers = { cookie: setup.headers.get('set-cookie')!.split(';')[0] };
    await setup.text();
    const me = await (await fetch(base + '/api/me', { headers })).json();
    const stream = await fetch(base + '/api/presence/stream?clientId=test-tab-1&locationId=' + me.locations[0].id, { headers });
    expect(stream.headers.get('content-type')).toContain('text/event-stream');
    const reader = stream.body!.getReader();
    expect((await reader.read()).done).toBe(false);

    const start = Date.now();
    child.kill('SIGTERM');
    expect(await exit, errors).toEqual([0, null]);
    expect(Date.now() - start).toBeLessThan(30_000);
    expect((await reader.read()).done).toBe(true);

    const db = new DatabaseSync(join(dataDir, 'pghl.db'), { readOnly: true });
    try {
      expect(db.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok');
      expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()?.n).toBe(1);
    } finally {
      db.close();
    }
  } finally {
    clearTimeout(watchdog);
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    await exit;
    rmSync(dataDir, { recursive: true, force: true });
  }
}, 45_000);
