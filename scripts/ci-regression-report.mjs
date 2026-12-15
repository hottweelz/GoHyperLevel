import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

// Exact assertions on upstream 09ea313. A new failure in one of these files is still flagged.
const baseline = new Set([
  "tests/agent-coverage.test.ts > (d) sub-account isolation and member rights > a sub-account key over MCP never reaches another sub-account’s records with the new tools",
  "tests/agent-coverage.test.ts > the everyday tools do what they say (MCP, real data) > tasks, appointments, contacts",
  "tests/gaps-sites-marketing.test.ts > own roles > assigns areas, enforces read-only areas, follows role changes and lets go on manual edits",
  "tests/office-engine.test.ts > with the (fake) engines > the agent edits a copy and the result is stored as a new version authored by the agent",
  "tests/office-engine.test.ts > with the (fake) engines > writes ranges of a spreadsheet through a script file and exports a PDF as a new linked file",
  "tests/office-engine.test.ts > with the (fake) engines > edits a PDF through a script confined to its folder",
  "tests/office-engine.test.ts > with the (fake) engines > turns a save in the presentation editor's own format into a new .pptx version",
  "tests/presence.test.ts > presence model (shared with the browser) > has an area for every menu entry, the same as the menu (web/src/main.tsx)",
  "tests/races2.test.ts > birthday and date workflows catch up on days the server was off (up to 3 days back, once per contact, date and year) > Geburtstag (contact.birthday): a missed day is sent late; older days, a new or a paused workflow are not",
  "tests/races2.test.ts > birthday and date workflows catch up on days the server was off (up to 3 days back, once per contact, date and year) > Datum erreicht (date.reached): the same rule",
  "tests/voice.test.ts > push-to-talk: speech to text > refuses what is not audio, empty uploads and recordings above the limit",
  "tests/wfx-crm.test.ts > deal, task, appointment > books, reschedules and cancels appointments",
  "tests/xr-spatial.test.ts > type scale for text that sets its own small size > really covers the app’s own small text (nothing is left out by a pattern gap)",
  "tests/xr-spatial.test.ts > the Raum-Modus stylesheets > shows what a pointer would only reveal: every hover-reveal in the app’s CSS is switched on here",
]);
const intermittent = new Set([
  "tests/sec-w10-testimonials.test.ts > video testimonials: size cap while streaming > reads at most the normal public body limit for an unknown upload",
  'tests/record-access-leaks.test.ts > [teardown timeout]',
]);
const errors = [];
const failures = [];
const files = new Set();
const totals = { passed: 0, failed: 0, skipped: 0, todo: 0 };
const expected = execFileSync('git', ['ls-files', '-z', 'tests/*.test.ts'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const expectedSet = new Set(expected);
const shards = Number(process.env.REGRESSION_SHARDS);
if (!Number.isSafeInteger(shards) || shards < 1) errors.push('Invalid shard count');
if (process.env.REGRESSION_JOB_RESULT !== 'success') errors.push(`Shard jobs: ${process.env.REGRESSION_JOB_RESULT}`);

for (let i = 1; i <= shards; i++) {
  try {
    const exit = readFileSync(`full-regression-${i}.exit`, 'utf8').trim();
    if (!['0', '1'].includes(exit)) throw new Error(`invalid test exit ${exit}`);
    const completion = JSON.parse(readFileSync(`full-regression-${i}.completion.json`, 'utf8'));
    if (completion.unhandledErrors !== 0 || !['passed', 'failed'].includes(completion.reason) || (completion.reason === 'passed') !== (exit === '0')) throw new Error('interrupted run or unhandled errors');
    const report = JSON.parse(readFileSync(`full-regression-${i}.json`, 'utf8'));
    if (!Array.isArray(report.testResults) || !report.testResults.length) throw new Error('empty test results');
    const counts = { passed: 0, failed: 0, skipped: 0, todo: 0 };
    let shardFailures = 0;
    for (const file of report.testResults) {
      if (typeof file.name !== 'string' || !Array.isArray(file.assertionResults) || !['passed', 'failed', 'skipped'].includes(file.status)) throw new Error('invalid file result');
      const match = file.name.replaceAll('\\', '/').match(/(?:^|\/)(tests\/.*\.test\.ts)$/);
      const path = match?.[1];
      if (!path || !expectedSet.has(path) || files.has(path)) throw new Error(`unexpected or duplicate file ${file.name}`);
      files.add(path);
      if (!file.assertionResults.length && file.status !== 'failed') throw new Error(`empty assertions in ${path}`);
      let failedAssertions = 0;
      for (const test of file.assertionResults) {
        if (!Object.hasOwn(counts, test.status) || !Array.isArray(test.ancestorTitles) || !test.ancestorTitles.every(x => typeof x === 'string') || typeof test.title !== 'string') throw new Error(`invalid assertion in ${path}`);
        counts[test.status]++;
        if (test.status === 'failed') {
          failedAssertions++;
          failures.push([path, ...test.ancestorTitles, test.title].join(' > '));
        }
      }
      if (failedAssertions && file.status !== 'failed') throw new Error(`failed assertion in non-failed file ${path}`);
      if (file.status === 'failed') {
        shardFailures++;
        if (failedAssertions && file.message) failures.push(path + ' > [suite failure]');
        if (!failedAssertions) {
          const reason = typeof file.message === 'string' && /Hook timed out/.test(file.message) && file.assertionResults.some(test => test.status === 'passed') ? '[teardown timeout]' : '[suite failure]';
          failures.push(path + ' > ' + reason);
        }
      }
    }
    for (const [status, key] of Object.entries({ passed: 'numPassedTests', failed: 'numFailedTests', skipped: 'numPendingTests', todo: 'numTodoTests' })) {
      if (!Number.isSafeInteger(report[key]) || report[key] !== counts[status]) throw new Error(`${key} does not match assertions`);
      totals[status] += counts[status];
    }
    if (report.numTotalTests !== Object.values(counts).reduce((a, b) => a + b, 0)) throw new Error('numTotalTests does not match assertions');
    if (typeof report.success !== 'boolean' || report.success !== (exit === '0') || (exit === '1') !== (shardFailures > 0)) throw new Error('exit, success and reported failures disagree');
  } catch (error) {
    errors.push(`Shard ${i}: ${error.message}`);
  }
}
const missing = expected.filter(path => !files.has(path));
if (!expected.length) errors.push('No tracked test files found');
if (missing.length) errors.push(`Missing test files (${missing.length}): ${missing.join(', ')}`);
const newFailures = failures.filter(name => !baseline.has(name) && !intermittent.has(name));
const summary = [
  '## Full regression', '',
  `Tests: ${totals.passed} passed, ${totals.failed} failed, ${totals.skipped} skipped, ${totals.todo} todo (${Object.values(totals).reduce((a, b) => a + b, 0)} total).`,
  `Received ${expected.length - missing.length} of ${expected.length} tracked files.`,
  'Baseline: 14 upstream assertions on 09ea313, plus one intermittent upload and one intermittent teardown timeout.',
];
for (const [label, names] of [['Report errors', errors], ['Outside baseline', newFailures], ['Known upstream', failures.filter(name => baseline.has(name))], ['Intermittent', failures.filter(name => intermittent.has(name))]]) {
  summary.push('', `### ${label} (${names.length})`, '', ...names.map(name => '- ' + name));
}
appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n');
if (errors.length || newFailures.length) process.exitCode = 1;
