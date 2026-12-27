import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchCapacityRetry } from '../src/dispatch.mjs';
import { createGitHub } from '../src/github.mjs';
import { serve, json } from './helpers/http.mjs';

const start = Date.parse('2026-12-26T20:00:00Z');
const env = { GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/counterfact.yml@refs/heads/release/ci' };
async function setup(t, status = 204) {
  const calls = [];
  const apiUrl = await serve(t, async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
    if (status === 204) { res.writeHead(status); res.end(); } else json(res, { message: 'denied' }, status);
  });
  return { calls, github: createGitHub({ apiUrl, token: 'job-token', repo: 'owner/repo' }) };
}
for (const mode of ['pull_request', 'daily']) test(`${mode}: dispatches this workflow/ref with preserved inputs and a 15-minute delay`, async t => {
  const s = await setup(t);
  const result = await dispatchCapacityRetry({ env, github: s.github, target: { mode, number: 7 }, payload: { inputs: { custom: 'unchanged' } }, now: start });
  assert.equal(result.message, 'Counterfact is still at capacity. A new run of this check will start automatically in 15 minutes.');
  assert.deepEqual(s.calls, [{ method: 'POST', url: '/repos/owner/repo/actions/workflows/counterfact.yml/dispatches', auth: 'Bearer job-token', body: {
    ref: 'release/ci', inputs: { custom: 'unchanged', 'pull-request': mode === 'daily' ? '' : '7', 'not-before': '2026-12-26T20:15:00.000Z', 'capacity-attempt': '1' },
  } }]);
});
for (const [reset, expected] of [['2026-12-26T22:00:00Z', '2026-12-26T22:00:00.000Z'], ['2026-12-27T03:00:00Z', '2026-12-26T20:15:00.000Z'], ['invalid', '2026-12-26T20:15:00.000Z']]) test(`bounded reset delay: ${reset}`, async t => {
  const s = await setup(t);
  await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: {}, outcome: { resetsAt: reset }, now: start });
  assert.equal(s.calls[0].body.inputs['not-before'], expected);
});
test('403 reports the prescribed permission fallback without claiming success', async t => {
  const s = await setup(t, 403);
  const result = await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: {}, now: start });
  assert.equal(result.message, "Counterfact is still at capacity. This check will run again automatically with the next daily check. To have it retry sooner, add `actions: write` to the workflow's permissions.");
});
test('eight dispatches end the chain, including across midnight', async t => {
  const s = await setup(t);
  const result = await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: { inputs: { 'capacity-attempt': '8', 'not-before': '2026-12-25T23:00:00Z' } }, now: start });
  assert.equal(s.calls.length, 0);
  assert.match(result.message, /limit of 8 automatic retries/);
});
test('a later retry advances the chain instead of starting it over', async t => {
  const s = await setup(t);
  await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'pull_request', number: 12 }, payload: { inputs: { 'capacity-attempt': '7', 'pull-request': '12', 'not-before': '2026-12-26T18:00:00Z' } }, now: start });
  assert.equal(s.calls[0].body.inputs['capacity-attempt'], '8');
});
for (const status of [422, 500]) test(`dispatch failure ${status} reports the next automatic daily attempt truthfully`, async t => {
  const s = await setup(t, status);
  const result = await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: {}, now: start });
  assert.doesNotMatch(result.message, /new run of this check will start/);
  assert.match(result.message, /daily check/);
});

test('manual workflows without dispatch inputs send a valid daily retry', async t => {
  const s = await setup(t);
  await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: { inputs: null }, now: start });
  assert.equal(s.calls[0].body.inputs['capacity-attempt'], '1');
});
test('an hour-long Retry-After extends the dispatched delay', async t => {
  const s = await setup(t);
  await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: {}, outcome: { retryAfterSeconds: 3600 }, now: start });
  assert.equal(s.calls[0].body.inputs['not-before'], '2026-12-26T21:00:00.000Z');
});
for (const status of [403, 422, 500]) test(`PR fallback ${status} gives a way to retry that PR`, async t => {
  const s = await setup(t, status);
  const result = await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'pull_request', number: 7 }, payload: {}, now: start });
  assert.doesNotMatch(result.message, /daily check/);
  assert.match(result.message, /comment `\/counterfact` again/);
});

test('PR retries preserve the original request and commit through the chain', async t => {
  const s = await setup(t);
  s.github.getWorkflowRun = async () => ({ title: 'Counterfact issue_comment 7 100', attempt: 1 });
  const target = { mode: 'pull_request', number: 7, headSha: 'abc123456789' };
  await dispatchCapacityRetry({ env: { ...env, GITHUB_RUN_ID: '1000' }, github: s.github, target, payload: {}, now: start });
  assert.equal(s.calls[0].body.inputs['capacity-request'], '1000:abc123456789');
  await dispatchCapacityRetry({ env: { ...env, GITHUB_RUN_ID: '1100' }, github: s.github, target, payload: { inputs: s.calls[0].body.inputs }, now: start });
  assert.equal(s.calls[1].body.inputs['capacity-request'], '1000:abc123456789');
  assert.equal(s.calls[1].body.inputs['capacity-attempt'], '2');
});

for (const outcome of [{ resetsAt: '2026-12-27T01:59:00Z' }, { retryAfterSeconds: 21540 }]) test(`dispatch leaves a reporting margin before the six-hour gate timeout: ${JSON.stringify(outcome)}`, async t => {
  const s = await setup(t);
  await dispatchCapacityRetry({ env, github: s.github, target: { mode: 'daily' }, payload: {}, outcome, now: start });
  assert.equal(s.calls[0].body.inputs['not-before'], '2026-12-27T01:30:00.000Z');
});

test('a workflow run number is never used as a run id', async t => {
  const s = await setup(t);
  await dispatchCapacityRetry({ env: { ...env, GITHUB_RUN_NUMBER: '10' }, github: s.github, target: { mode: 'pull_request', number: 7, headSha: 'abc123456789' }, payload: {}, now: start });
  assert.equal(s.calls[0].body.inputs['capacity-request'], undefined);
});

test('PR dispatch requires a request-aware run title and preserves the origin run id', async () => {
  const calls = [];
  let title = 'Counterfact';
  const github = { getWorkflowRun: async () => ({ title }), dispatchWorkflow: async (...args) => calls.push(args) };
  const target = { mode: 'pull_request', number: 7, headSha: 'abc123456789' };
  const runEnv = { ...env, GITHUB_RUN_ID: '1000', GITHUB_RUN_NUMBER: '10' };
  const missingSetup = await dispatchCapacityRetry({ env: runEnv, github, target, payload: {}, now: start });
  assert.match(missingSetup.message, /capacity retry inputs/); assert.equal(calls.length, 0);
  title = 'Counterfact issue_comment 7 100';
  await dispatchCapacityRetry({ env: runEnv, github, target, payload: {}, now: start });
  assert.equal(calls[0][2]['capacity-request'], '1000:abc123456789');
  title = 'Counterfact workflow_dispatch 7 1000:abc123456789';
  await dispatchCapacityRetry({ env: { ...runEnv, GITHUB_RUN_ID: '1100' }, github, target, payload: { inputs: calls[0][2] }, now: start });
  assert.equal(calls[1][2]['capacity-request'], '1000:abc123456789');
});

test('a manually rerun PR check stops automatic dispatch rather than repeating its chain', async () => {
  const calls = [];
  const github = { getWorkflowRun: async () => ({ title: 'Counterfact issue_comment 7 100', attempt: 2 }), dispatchWorkflow: async (...args) => calls.push(args) };
  const result = await dispatchCapacityRetry({ env: { ...env, GITHUB_RUN_ID: '1000' }, github, target: { mode: 'pull_request', number: 7, headSha: 'abc123456789' }, payload: {}, now: start });
  assert.equal(calls.length, 0); assert.match(result.message, /automatic retries have stopped/i); assert.match(result.message, /comment `\/counterfact` again/);
});
