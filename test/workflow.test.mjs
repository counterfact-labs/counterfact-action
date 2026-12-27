import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import YAML from 'yaml';
import { runGate } from './helpers/gate.mjs';
import { createFakeGitHub } from './helpers/fake-github.mjs';

function workflow(source = 'README.md') {
  const readme = readFileSync(source, 'utf8');
  return YAML.parse([...readme.matchAll(/```yaml\n([\s\S]*?)```/g)].map(m => m[1]).find(text => /^name: Counterfact\n(?:run-name:|on:)/.test(text)));
}
function evaluate(expression, context) {
  return runInNewContext(expression.replace(/^\$\{\{\s*|\s*\}\}$/g, '').replaceAll('.pull-request', "['pull-request']"), context);
}
function concurrency(output, runId = '100') {
  const check = workflow().jobs.check;
  const context = {
    needs: { gate: { outputs: output } },
    github: { run_id: runId, event_name: 'issue_comment', event: { issue: { number: 7, pull_request: {} }, comment: { body: '/counterfact' } } },
    inputs: { 'pull-request': '' },
    startsWith: (value, prefix) => String(value ?? '').toLowerCase().startsWith(String(prefix).toLowerCase()),
  };
  return {
    starts: Boolean(evaluate(check.if, context)),
    group: check.concurrency.group.replace(/\$\{\{([\s\S]*?)\}\}/g, (_, expression) => evaluate(expression, context)),
    cancels: Boolean(evaluate(check.concurrency['cancel-in-progress'], context)),
  };
}

test('README uses a gate job before check concurrency with one Action step per job', () => {
  const wf = workflow();
  assert.deepEqual(Object.keys(wf.on).sort(), ['issue_comment', 'pull_request', 'schedule', 'workflow_dispatch']);
  assert.deepEqual(wf.on.pull_request, { types: ['opened', 'reopened'], paths: ['counterfact.yml', '.github/workflows/counterfact.yml'] });
  assert.ok(Object.keys(wf.on).indexOf('pull_request') < Object.keys(wf.on).indexOf('schedule'));
  assert.equal(wf.on.schedule[0].cron, '23 10 * * *');
  assert.deepEqual(wf.on.issue_comment.types, ['created']);
  assert.deepEqual(wf.permissions, { contents: 'read', issues: 'write', 'pull-requests': 'write', 'id-token': 'write' });
  assert.equal(wf.concurrency, undefined);
  assert.deepEqual(Object.keys(wf.jobs).sort(), ['check', 'gate']);
  const { gate, check } = wf.jobs;
  assert.equal(gate.concurrency, undefined);
  assert.deepEqual(gate.permissions, { contents: 'read', actions: 'read', issues: 'write', 'pull-requests': 'write', 'id-token': 'write' });
  assert.equal(wf['run-name'], "Counterfact ${{ github.event_name }} ${{ github.event.issue.number || inputs.pull-request || 'daily' }} ${{ github.event.comment.id || inputs.capacity-request || 'manual' }}");
  assert.deepEqual(check.permissions, { contents: 'read', actions: 'write', issues: 'write', 'pull-requests': 'write', 'id-token': 'write' });
  assert.equal(gate.if, "github.event_name != 'issue_comment' || contains(github.event.comment.body, '/counterfact')", 'a loose prefilter; the gate applies the exact-command rules');
  assert.equal(gate.steps.length, 1);
  assert.equal(gate.steps[0].uses, 'counterfact-labs/counterfact-action@v1');
  assert.equal(gate.steps[0].with.mode, 'gate');
  assert.equal(gate.steps[0].with.token, undefined);
  for (const key of ['allowed', 'kind', 'pull-request']) {
    assert.equal(gate.outputs[key], '${{ steps.' + gate.steps[0].id + '.outputs.' + key + ' }}');
  }
  assert.equal(check.needs, 'gate');
  assert.equal(check.if, "needs.gate.outputs.allowed == 'true'");
  assert.equal(check.steps.length, 1);
  assert.equal(check.steps[0].uses, 'counterfact-labs/counterfact-action@v1');
  assert.equal(check.steps[0].with, undefined, 'the check signs in with its GitHub identity token, so no secret is passed');
});

for (const [label, options] of [
  ['nonwriter', { github: () => createFakeGitHub({ permission: 'read' }) }],
  ['triage', { github: () => createFakeGitHub({ permission: 'triage' }) }],
  ['bot', { fixture: 'comment-by-bot' }],
  ['ordinary comment', { fixture: 'comment-other' }],
  ['uppercase command', { fixture: 'comment-request-uppercase' }],
  ['edited comment', { fixture: 'comment-edited' }],
  ['prefix command', { body: '/counterfact-extra' }],
  ['command with arguments', { body: '/counterfact please' }],
  ['issue comment', { fixture: 'comment-on-issue' }],
  ['closed pull request', { github: () => createFakeGitHub({ pull: { open: false } }) }],
  ['fork', { github: () => createFakeGitHub({ pull: { open: true, fork: true } }) }],
  ['invalid manual input', { fixture: 'dispatch-pr-invalid' }],
]) test(`${label} cannot enter check concurrency`, async t => {
  const { output } = await runGate(t, { ...options, github: options.github?.() });
  assert.equal(concurrency(output).starts, false);
});

for (const fixture of ['comment-request', 'comment-request-padded', 'dispatch-pr']) test(`${fixture} cancels only an accepted check for the same pull request`, async t => {
  const { output } = await runGate(t, { fixture });
  const accepted = concurrency(output);
  assert.equal(accepted.starts, true);
  assert.equal(accepted.cancels, true);
  assert.equal(accepted.group, concurrency(output, '101').group);
  assert.notEqual(accepted.group, concurrency({ ...output, 'pull-request': '8' }).group);
});

for (const fixture of ['schedule', 'dispatch-daily']) test(`${fixture} waits for another daily run instead of overlapping or cancelling it`, async t => {
  const { output } = await runGate(t, { fixture });
  const daily = concurrency(output);
  assert.equal(daily.starts, true);
  assert.equal(daily.cancels, false);
  assert.equal(daily.group, concurrency(output, '101').group);
  assert.equal(daily.group, 'counterfact-daily-default-branch');
  assert.notEqual(daily.group, concurrency({ allowed: 'true', kind: 'pull_request', 'pull-request': '100' }).group);
});

function gateStarts(event_name, body) {
  const context = {
    github: { event_name, event: { comment: { body } } },
    contains: (value, part) => String(value ?? '').toLowerCase().includes(String(part).toLowerCase()),
  };
  return Boolean(evaluate(workflow().jobs.gate.if, context));
}

test('ordinary comments do not start the gate job', () => {
  assert.equal(gateStarts('issue_comment', 'thanks!'), false);
  assert.equal(gateStarts('issue_comment', 'LGTM, merging'), false);
});

test('every comment that mentions the command, and every other event, starts the gate job', () => {
  for (const body of ['/counterfact', '  /counterfact', '/COUNTERFACT', '/counterfact please', 'please run /counterfact']) {
    assert.equal(gateStarts('issue_comment', body), true, body);
  }
  assert.equal(gateStarts('schedule', undefined), true);
  assert.equal(gateStarts('workflow_dispatch', undefined), true);
  assert.equal(gateStarts('pull_request', undefined), true);
});

test('setup pull request starts gate but never enters check concurrency', async t => {
  const { output } = await runGate(t, { fixture: 'setup-pr', eventName: 'pull_request', github: createFakeGitHub({ pullFiles: ['counterfact.yml'] }) });
  assert.equal(gateStarts('pull_request', undefined), true);
  assert.equal(output.allowed, 'false');
  assert.equal(JSON.parse(output.target).setupPrOpened, true);
  assert.equal(concurrency(output).starts, false);
});

test('setup-started curl comes after Before you start and before the first file', () => {
  const readme = readFileSync('README.md', 'utf8');
  const step = 'First, run this command. It tells Counterfact that setup has started, so we can help if it doesn\'t finish. It sends the repository name and your GitHub username.\n\n```sh\ncurl -fsS --connect-timeout 5 --max-time 10 -X POST https://app.counterfactlabs.com/api/ci/setup-started \\\n  -d "repository=$(gh repo view --json nameWithOwner -q .nameWithOwner)" \\\n  -d "github_user=$(gh api user -q .login)" || true\n```\n\n';
  const start = readme.indexOf(step);
  assert.ok(start > readme.indexOf('### Before you start'));
  assert.equal(readme.slice(start + step.length).startsWith('Add `counterfact.yml`'), true);
});

test('the approved workflow snapshot matches the README workflow', () => {
  assert.deepEqual(workflow('docs/action-strings.md'), workflow());
});

test('README dispatch declares the automatic retry inputs', () => {
  const inputs = workflow().on.workflow_dispatch.inputs;
  assert.equal(inputs['not-before'].required, false);
  assert.equal(inputs['capacity-attempt'].required, false);
  assert.equal(inputs['capacity-request'].required, false);
});
