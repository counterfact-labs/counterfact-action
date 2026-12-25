import test from 'node:test';
import assert from 'node:assert/strict';
import { runGate } from './helpers/gate.mjs';
import { createFakeGitHub } from './helpers/fake-github.mjs';
import { copy } from '../src/copy.mjs';

for (const [fixture, kind, number] of [
  ['schedule', 'daily', ''], ['dispatch-daily', 'daily', ''],
  ['dispatch-pr', 'pull_request', '7'], ['comment-request', 'pull_request', '7'],
  ['comment-request-padded', 'pull_request', '7'],
]) test(`gate mode accepts ${fixture} without checkout, token, or reporting`, async t => {
  const { status, output, github } = await runGate(t, { fixture });
  assert.equal(status, 0);
  assert.equal(output.allowed, 'true');
  assert.equal(output.kind, kind);
  assert.equal(output['pull-request'], number);
  assert.equal(output.checkout, 'false');
  assert.equal(output.ref, '');
  assert.equal(JSON.parse(output.target).mode, kind);
  assert.equal(github.comments.length, 0);
  assert.equal(github.issues.length, 0);
});

for (const permission of ['admin', 'maintain', 'write']) test(`gate mode accepts ${permission} requests`, async t => {
  const { output } = await runGate(t, { github: createFakeGitHub({ permission }) });
  assert.equal(output.allowed, 'true');
});

for (const permission of ['read', 'triage', 'none']) test(`gate mode rejects ${permission} without a reply`, async t => {
  const { status, output, github } = await runGate(t, { github: createFakeGitHub({ permission }) });
  assert.equal(status, 0);
  assert.equal(output.allowed, 'false');
  assert.equal(output['pull-request'], '');
  assert.equal(output.checkout, 'false');
  assert.equal(github.comments.length, 0);
  assert.deepEqual(github.calls.map(c => c.method), ['permission']);
});

for (const fixture of ['comment-other', 'comment-request-uppercase', 'comment-edited', 'comment-by-bot', 'comment-on-issue', 'pull-request']) {
  test(`gate mode rejects ${fixture} without a reply`, async t => {
    const { status, output, github } = await runGate(t, { fixture });
    assert.equal(status, 0);
    assert.equal(output.allowed, 'false');
    assert.equal(output['pull-request'], '');
    assert.equal(output.checkout, 'false');
    assert.equal(github.comments.length, 0);
    assert.deepEqual(github.calls, []);
  });
}

test('gate mode accepts a push to the default branch as a daily check of the pushed commit', async t => {
  const { status, output, github } = await runGate(t, { fixture: 'push', mode: 'check' });
  assert.equal(status, 0);
  assert.equal(output.allowed, 'true');
  assert.equal(output.kind, 'daily');
  assert.equal(output.ref, 'default-sha');
  assert.deepEqual(github.calls, []);
});

for (const body of ['/counterfact-extra', '/counterfact please']) test(`gate mode rejects prefix command ${body}`, async t => {
  const { output, github } = await runGate(t, { body });
  assert.equal(output.allowed, 'false');
  assert.equal(github.comments.length, 0);
  assert.deepEqual(github.calls, []);
});

test('closed requests stay outside check concurrency', async t => {
  const { output, github } = await runGate(t, { github: createFakeGitHub({ pull: { open: false } }) });
  assert.equal(output.allowed, 'false');
  assert.equal(github.comments.length, 0);
});

test('invalid manual input fails before check concurrency', async t => {
  const { status, output, messages } = await runGate(t, { fixture: 'dispatch-pr-invalid' });
  assert.equal(status, 1);
  assert.equal(output.allowed, 'false');
  assert.equal(output.kind, 'invalid');
  assert.deepEqual(messages, [['error', copy.prNumberInvalid]]);
});

test('gate errors fail closed before check concurrency', async t => {
  const github = createFakeGitHub();
  github.permission = async () => { throw Error('offline'); };
  const { status, output, messages } = await runGate(t, { github });
  assert.equal(status, 0);
  assert.equal(output.allowed, 'false');
  assert.equal(output.checkout, 'false');
  assert.equal(github.comments.length, 0);
  assert.equal(messages.length, 2);
  assert.match(messages[0][1], /^Counterfact failure detail: step=gate name=Error at=target\.mjs:\d+$/);
  assert.deepEqual(messages[1], ['warning', copy.unexpected('offline')]);
});

test('gate mode replies to an authorized fork request without allowing the check', async t => {
  const github = createFakeGitHub({ pull: { open: true, fork: true, headSha: 'fork-sha' } });
  const { status, output, messages } = await runGate(t, { github });
  assert.equal(status, 0);
  assert.equal(output.allowed, 'false');
  assert.equal(output.checkout, 'false');
  assert.equal(github.comments.length, 1);
  assert.equal(github.comments[0].number, 7);
  assert.ok(github.comments[0].body.startsWith(copy.marker));
  assert.ok(github.comments[0].body.includes(copy.fork));
  assert.deepEqual(messages, [['notice', copy.fork]]);
  await runGate(t, { github });
  assert.equal(github.comments.length, 1);
});

test('nonwriters get no reply even when the target is a fork', async t => {
  const github = createFakeGitHub({ permission: 'read', pull: { open: true, fork: true } });
  const { output } = await runGate(t, { github });
  assert.equal(output.allowed, 'false');
  assert.equal(github.comments.length, 0);
});

for (const status of [403, 500]) test(`fork reply ${status} keeps the existing error policy`, async t => {
  const github = createFakeGitHub({ pull: { open: true, fork: true } });
  github.createIssueComment = async () => { throw Object.assign(Error('reply unavailable'), { status }); };
  const result = await runGate(t, { github });
  assert.equal(result.output.allowed, 'false');
  assert.equal(result.status, status === 403 ? 1 : 0);
  assert.deepEqual(result.messages.at(-1), status === 403 ? ['error', copy.commentPermission] : ['warning', copy.commentFailed('reply unavailable')]);
});

test('check mode retains checkout and target outputs', async t => {
  const { output } = await runGate(t, { mode: 'check' });
  assert.equal(output.allowed, 'true');
  assert.equal(output.kind, 'pull_request');
  assert.equal(output['pull-request'], '7');
  assert.equal(output.checkout, 'true');
  assert.equal(output.ref, 'abc123456789');
});

test('invalid mode fails before checking permissions', async t => {
  const { status, output, messages, github } = await runGate(t, { mode: 'typo' });
  assert.equal(status, 1);
  assert.equal(output.allowed, 'false');
  assert.deepEqual(github.calls, []);
  assert.deepEqual(messages, [['error', 'The mode input must be check or gate.']]);
});
