import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(new URL('../.github/workflows/cla.yml', import.meta.url), 'utf8');
const signature = 'I have read the CLA Document and I hereby sign the CLA';

describe('privileged CLA workflow', () => {
  it('pins the reviewed v2.6.1 release and runs only that action', () => {
    const actions = [...workflow.matchAll(/^\s*(?:- )?uses: (\S+)/gm)].map((match) => match[1]);
    expect(actions).toEqual(['contributor-assistant/github-action@ca4a40a7d1004f18d9960b404b97e5f30a505a08']);
    expect(workflow).not.toMatch(/^\s*(?:- )?(?:run|checkout|repository|ref):/m);
    expect(workflow).not.toMatch(/PERSONAL_ACCESS_TOKEN|secrets\.(?!GITHUB_TOKEN\b)/);
  });

  it('grants only the job permissions used by the reviewed action', () => {
    expect(workflow).toMatch(/^permissions: \{\}$/m);
    const permissions = workflow.match(/^    permissions:\n((?:^      [^\n]*\n)+)/m)?.[1];
    expect(permissions?.split('\n').map((line) => line.replace(/\s+#.*$/, '').trim()).filter(Boolean)).toEqual([
      'actions: write',
      'contents: write',
      'pull-requests: write',
    ]);
    expect(workflow.match(/^\s*permissions:/gm)).toHaveLength(2);
  });

  it('keeps PR events and accepts only the two CLA comments on pull requests', () => {
    expect(workflow).toMatch(/  issue_comment:\n    types: \[created\]/);
    expect(workflow).toMatch(/  pull_request_target:\n    types: \[opened, closed, synchronize\]/);
    expect(workflow).not.toMatch(/^  (?:pull_request|workflow_run|workflow_dispatch):/m);
    const condition = workflow.match(/^    if: >-\n([\s\S]*?)^    steps:/m)?.[1].trim();
    expect(condition).toBeTruthy();
    const accepts = (eventName: string, event: object) => Boolean(runInNewContext(`(${condition})`, {
      github: { event_name: eventName, event },
    }, { timeout: 1000 }));

    expect(accepts('pull_request_target', {})).toBe(true);
    for (const body of ['recheck', signature]) {
      expect(accepts('issue_comment', { issue: { pull_request: {} }, comment: { body } })).toBe(true);
      expect(accepts('issue_comment', { issue: {}, comment: { body } })).toBe(false);
    }
    for (const body of ['unrelated', 'recheck\n', `${signature}\n`, '$(touch /tmp/cla-injection)', '${{ secrets.GITHUB_TOKEN }}']) {
      expect(accepts('issue_comment', { issue: { pull_request: {} }, comment: { body } })).toBe(false);
    }
  });

  it('keeps signatures on the dedicated branch without a remote credential', () => {
    expect(workflow).toMatch(/^          path-to-signatures: signatures\/version1\/cla\.json$/m);
    expect(workflow).toMatch(/^          branch: cla-signatures$/m);
    expect(workflow).toMatch(/^          allowlist: dependabot\[bot\],github-actions\[bot\]$/m);
    expect(workflow).toMatch(/^          GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}$/m);
    expect(workflow).not.toMatch(/^\s*(?:remote-repository-name|remote-organization-name):/m);
  });
});
