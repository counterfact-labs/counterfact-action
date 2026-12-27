import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { finish } from '../src/finish.mjs';
import { acknowledgeComment } from '../src/comment.mjs';
import { renderComment } from '../src/render.mjs';
import { createRedactor, reportTokens } from '../src/redact.mjs';
import { toInertText } from '../src/inert.mjs';
import { createFakeGitHub } from './helpers/fake-github.mjs';
import { report } from './helpers/outcomes.mjs';

async function context(t) {
  const dir = await mkdtemp(join(tmpdir(), 'cf-finish-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = { GITHUB_EVENT_NAME: 'issue_comment', GITHUB_RUN_ID: '1234', GITHUB_REPOSITORY: 'owner/repo', GITHUB_EVENT_PATH: join(dir, 'event.json'), GITHUB_STEP_SUMMARY: join(dir, 'summary') };
  await writeFile(env.GITHUB_EVENT_PATH, JSON.stringify({ issue: { number: 7 } }));
  const body = renderComment({ shortSha: 'abc1234', branch: 'main', agents: [await report('pr-new-and-fixed')] });
  const github = createFakeGitHub({ comments: [{ id: 7, body, userType: 'Bot' }] });
  await acknowledgeComment(github, { number: 7, headSha: 'abc123456789', env });
  return { env, github };
}

test('cleanup after an interrupted check replaces its running message and preserves findings', async t => {
  const c = await context(t);
  assert.equal(await finish(c), 0);
  assert.equal(c.github.comments.length, 1); assert.equal(c.github.comments[0].id, 7);
  assert.doesNotMatch(c.github.comments[0].body, /is running|counterfact-action:running/);
  assert.match(c.github.comments[0].body, /stopped before posting its results/);
  assert.match(c.github.comments[0].body, /Approval is missing/);
  assert.match(await readFile(c.env.GITHUB_STEP_SUMMARY, 'utf8'), /stopped before posting its results/);
});

for (const newer of [false, true]) test(`cleanup leaves a completed or newer reply alone: newer ${newer}`, async t => {
  const c = await context(t);
  if (newer) await acknowledgeComment(c.github, { number: 7, headSha: 'def567890123', env: { ...c.env, GITHUB_RUN_ID: '1235' } });
  else c.github.comments[0].body = 'Completed results';
  const shown = c.github.comments[0].body;
  assert.equal(await finish(c), 0); assert.equal(c.github.comments[0].body, shown);
});

test('cleanup retries temporary GitHub failures and stops after replacing the message', async t => {
  const c = await context(t); const update = c.github.updateIssueComment; let writes = 0; const sleeps = [];
  c.github.updateIssueComment = async (...args) => { if (++writes < 3) throw Object.assign(Error('offline'), { status: 503 }); return update(...args); };
  assert.equal(await finish({ ...c, sleep: async ms => sleeps.push(ms) }), 0);
  assert.deepEqual(sleeps, [1000, 2000]); assert.equal(writes, 3);
  assert.doesNotMatch(c.github.comments[0].body, /is running/);
});

for (const completed of [false, true]) test(`cleanup cannot verify GitHub without failing the check, results already posted: ${completed}`, async t => {
  const c = await context(t), annotations = [], sleeps = [];
  if (completed) c.github.comments[0].body = 'Completed results';
  const before = c.github.comments[0].body;
  c.github.listIssueComments = async () => { throw Object.assign(Error('offline'), { status: 503 }); };
  assert.equal(await finish({ ...c, annotate: (kind, text) => annotations.push({ kind, text }), sleep: async ms => sleeps.push(ms) }), 0);
  assert.deepEqual(sleeps, [1000, 2000]); assert.equal(c.github.comments[0].body, before);
  assert.equal(annotations.filter(a => a.kind === 'warning').length, 1);
  for (const text of [JSON.stringify(annotations), await readFile(c.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.match(text, /could not verify its running comment/);
    assert.doesNotMatch(text, /stopped before posting its results/);
  }
});

test('a summary write failure after cleanup does not claim the running comment could not be verified', async t => {
  const c = await context(t), annotations = [];
  c.env.GITHUB_STEP_SUMMARY = c.env.GITHUB_EVENT_PATH + '/missing/summary';
  assert.equal(await finish({ ...c, annotate: (kind, text) => annotations.push({ kind, text }) }), 0);
  assert.doesNotMatch(c.github.comments[0].body, /is running|counterfact-action:running/);
  assert.match(c.github.comments[0].body, /stopped before posting its results/);
  assert.equal(annotations.filter(a => a.kind === 'warning').length, 0);
  assert.ok(annotations.some(a => a.kind === 'log' && /cleanup_summary/.test(a.text)));
});

test('startup errors reach the job summary without a GitHub request', async t => {
  const c = await context(t);
  await promisify(execFile)(process.execPath, ['src/main.mjs'], { env: { ...process.env, ...c.env, CF_ACTION_TARGET: 'invalid', CF_ACTION_GITHUB_TOKEN: 'ghs_secret' } });
  const summary = await readFile(c.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /Action stopped unexpectedly/); assert.doesNotMatch(summary, /ghs_secret/);
});

test('the shared redactor handles all report credentials in raw and escaped text', () => {
  const env = { CF_ACTION_TOKEN: 'cf_s!ecret', CF_ACTION_GITHUB_TOKEN: 'gh_secret', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'runner_token', GH_TOKEN: 'gh_other' };
  const tokens = reportTokens(env), redact = createRedactor(tokens);
  for (const token of tokens) {
    assert.equal(redact(token), '[redacted]'); assert.equal(redact(toInertText(token)), '[redacted]');
  }
});
