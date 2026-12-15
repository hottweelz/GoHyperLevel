import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const knownTitle = 'refuses what is not audio, empty uploads and recordings above the limit';
const knownAncestor = 'push-to-talk: speech to text';

type Assertion = { ancestorTitles: string[]; title: string; status: string };
function runGate(mode: 'baseline' | 'new' | 'missing' | 'partial' | 'bad-count' | 'interrupted' | 'bad-exit' | 'unhandled' | 'malformed' | 'missing-completion' | 'job-failed' | 'extra-suite' | 'empty-assertions') {
  const dir = mkdtempSync(join(tmpdir(), 'ci-gate-'));
  try {
    mkdirSync(join(dir, 'tests'));
    execFileSync('git', ['init', '-q', dir]);
    for (let i = 1; i <= 4; i++) {
      const name = i === 1 ? 'voice' : `fixture-${i}`;
      const path = `tests/${name}.test.ts`;
      writeFileSync(join(dir, path), '');
      const failed = i === 1;
      const assertion: Assertion = { ancestorTitles: [knownAncestor], title: mode === 'new' ? 'new failure' : knownTitle, status: failed ? 'failed' : 'passed' };
      const report = { numTotalTests: 1, numPassedTests: failed ? 0 : 1, numFailedTests: failed ? 1 : 0, numPendingTests: 0, numTodoTests: 0, success: !failed, testResults: [{ name: `/checkout/${path}`, status: failed ? 'failed' : 'passed', message: '', assertionResults: [assertion] }] };
      if (mode === 'extra-suite' && i === 1) report.testResults[0].message = 'unexpected suite error';
      if (mode === 'empty-assertions' && i === 2) report.testResults[0].assertionResults = [];
      if (mode === 'bad-count' && i === 2) report.numTotalTests++;
      if (mode === 'partial' && i === 2) report.testResults = [];
      if (mode === 'interrupted' && i === 2) report.testResults[0].assertionResults[0].status = 'pending-interrupted';
      if (!(mode === 'missing' && i === 4)) writeFileSync(join(dir, `full-regression-${i}.json`), mode === 'malformed' && i === 2 ? '{' : JSON.stringify(report));
      if (!(mode === 'missing-completion' && i === 2)) writeFileSync(join(dir, `full-regression-${i}.completion.json`), JSON.stringify({ unhandledErrors: mode === 'unhandled' && i === 1 ? 1 : 0, reason: failed ? 'failed' : 'passed' }));
      writeFileSync(join(dir, `full-regression-${i}.exit`), mode === 'bad-exit' && i === 2 ? '127\n' : failed ? '1\n' : '0\n');
    }
    execFileSync('git', ['-C', dir, 'add', 'tests']);
    const args = [join(root, 'scripts/ci-regression-report.mjs')];
    const result = spawnSync(process.execPath, args, {
      cwd: dir, encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: join(dir, 'summary'), REGRESSION_SHARDS: '4', REGRESSION_JOB_RESULT: mode === 'job-failed' ? 'failure' : 'success' },
    });
    return { ...result, summary: readFileSync(join(dir, 'summary'), 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('full regression CI gate', () => {
  it('makes shard infrastructure and report failures block CI', () => {
    const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
    const jobs = workflow.split('  full-regression:')[1].split('  docker:')[0];
    expect(jobs).not.toMatch(/continue-on-error:\s*true/);
    expect(jobs).toContain('run: node scripts/ci-regression-report.mjs');
    expect(jobs).toContain('if: always()');
  });
  it('accepts an exact named baseline assertion and writes a summary', () => {
    const result = runGate('baseline');
    expect(result.status, result.stderr).toBe(0);
    expect(result.summary).toContain(knownTitle);
  });
  it.each(['new', 'missing', 'partial', 'bad-count', 'interrupted', 'bad-exit', 'unhandled', 'malformed', 'missing-completion', 'job-failed', 'extra-suite', 'empty-assertions'] as const)('blocks %s', mode => {
    const result = runGate(mode);
    expect(result.status, result.stderr).toBe(1);
  });
});
