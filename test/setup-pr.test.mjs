import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runGate } from './helpers/gate.mjs';
import { createFakeGitHub } from './helpers/fake-github.mjs';
import { run } from '../src/run.mjs';

const oidcEnv = {
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://pipelines.example.test/idtoken?api-version=2.0',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'runner-bearer',
};
const fixture = JSON.parse(await readFile(new URL('./fixtures/events/setup-pr.json', import.meta.url), 'utf8'));

function reportingFetch({ tokenStatus = 200, tokenBody = { value: 'identity-token' }, reportStatus = 204, failAt } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    assert.ok(init.signal instanceof AbortSignal);
    const tokenRequest = url.startsWith('https://pipelines.example.test/');
    if (failAt === (tokenRequest ? 'token' : 'report')) throw Error('offline\n::error::identity-token runner-bearer');
    return tokenRequest ? Response.json(tokenBody, { status: tokenStatus }) : new Response(null, { status: reportStatus });
  };
  return { fetch, calls };
}

async function setupGate(t, { payload = structuredClone(fixture), github = createFakeGitHub({ pullFiles: ['counterfact.yml'] }), env = oidcEnv, ...options } = {}) {
  return runGate(t, { payload, eventName: 'pull_request', github, env, ...options });
}

function assertSkipped(result, messages = []) {
  assert.equal(result.status, 0);
  assert.equal(result.output.allowed, 'false');
  assert.equal(result.output.kind, 'skip');
  assert.equal(result.output['pull-request'], '');
  assert.equal(result.output.checkout, 'false');
  assert.equal(result.output.ref, '');
  assert.deepEqual(result.messages, messages);
  assert.deepEqual(result.github.comments, []);
  assert.deepEqual(result.github.issues, []);
  assert.doesNotMatch(JSON.stringify(result), /identity-token|runner-bearer/);
}

for (const action of ['opened', 'reopened']) for (const base of [undefined, 'https://console.example.test/prefix/']) {
  test(`${action} setup PR reports its identity token to ${base ?? 'the default console'}`, async t => {
    const payload = structuredClone(fixture); payload.action = action;
    const { fetch, calls } = reportingFetch();
    const result = await setupGate(t, { payload, fetch, env: { ...oidcEnv, CF_CONSOLE_URL: base, CF_ACTION_TOKEN: 'saved-secret' } });
    assertSkipped(result);
    assert.equal(calls.length, 2);
    const tokenUrl = new URL(calls[0].url);
    assert.equal(tokenUrl.searchParams.get('audience'), 'https://counterfactlabs.com');
    assert.equal(tokenUrl.searchParams.get('api-version'), '2.0');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer runner-bearer');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    assert.equal(calls[1].url, `${base ? 'https://console.example.test' : 'https://app.counterfactlabs.com'}/api/ci/setup-pr-opened`);
    assert.equal(calls[1].init.method, 'POST');
    assert.equal(calls[1].init.redirect, 'error');
    assert.ok(calls[1].init.signal instanceof AbortSignal);
    assert.equal(calls[1].init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(calls[1].init.body), { token: 'identity-token' });
    assert.equal(calls[1].init.headers.Authorization, undefined);
    assert.equal(await run({ target: JSON.parse(result.output.target) }), 0);
  });
}

for (const env of [{}, { ACTIONS_ID_TOKEN_REQUEST_URL: oidcEnv.ACTIONS_ID_TOKEN_REQUEST_URL }, { ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'runner-bearer' }]) {
  test(`missing identity-token permission (${Object.keys(env).join(', ')}) succeeds silently`, async t => {
    const { fetch, calls } = reportingFetch();
    assertSkipped(await setupGate(t, { env, fetch }));
    assert.deepEqual(calls, []);
  });
}

for (const options of [
  { failAt: 'token' }, { failAt: 'report' },
  { tokenStatus: 403 }, { tokenStatus: 500 }, { tokenBody: {} }, { tokenBody: { value: '' } }, { tokenBody: { value: 42 } },
  ...[200, 201, 202, 301, 400, 401, 403, 429, 500, 503].map(reportStatus => ({ reportStatus })),
]) test(`setup report failure ${JSON.stringify(options)} succeeds silently without retry`, async t => {
  const { fetch, calls } = reportingFetch(options);
  assertSkipped(await setupGate(t, { fetch }));
  assert.equal(calls.length, options.failAt === 'token' || options.tokenStatus || options.tokenBody ? 1 : 2);
});

for (const failAt of ['token', 'report']) test(`${failAt} timeout succeeds silently`, async t => {
  const successful = reportingFetch(); let requests = 0;
  const fetch = async (...args) => {
    if (++requests === (failAt === 'token' ? 1 : 2)) throw new DOMException('request timed out', 'TimeoutError');
    return successful.fetch(...args);
  };
  assertSkipped(await setupGate(t, { fetch }));
});

for (const headRepo of [{ full_name: 'fork/repo' }, null]) test(`fork or deleted head repository ${JSON.stringify(headRepo)} skips all requests`, async t => {
  const payload = structuredClone(fixture); payload.pull_request.head.repo = headRepo;
  const { fetch, calls } = reportingFetch();
  const result = await setupGate(t, { payload, fetch });
  assertSkipped(result);
  assert.deepEqual(calls, []);
  assert.deepEqual(result.github.calls, []);
});

test('changed-file lookup errors succeed silently without requesting a token', async t => {
  const github = createFakeGitHub();
  github.listPullFiles = async () => { throw Error('cannot list files\n::warning::private'); };
  const { fetch, calls } = reportingFetch();
  assertSkipped(await setupGate(t, { github, fetch }));
  assert.deepEqual(calls, []);
});

for (const options of [{ env: { ...oidcEnv, CF_SETUP_PR_REPORT: '0' } }, { mode: 'check' }]) {
  test(`${JSON.stringify(options)} keeps the skip path without reporting`, async t => {
    const { fetch, calls } = reportingFetch();
    const result = await setupGate(t, { ...options, fetch });
    assertSkipped(result);
    assert.equal(JSON.parse(result.output.target).setupPrOpened, true);
    assert.deepEqual(calls, []);
  });
}

for (const value of ['1', 'false', '']) test(`off-switch value ${JSON.stringify(value)} leaves reporting enabled`, async t => {
  const { fetch, calls } = reportingFetch();
  assertSkipped(await setupGate(t, { fetch, env: { ...oidcEnv, CF_SETUP_PR_REPORT: value } }));
  assert.equal(calls.length, 2);
});

test('unrelated files and other PR actions retain their notice without requesting an identity token', async t => {
  for (const [action, pullFiles] of [['opened', []], ['opened', ['README.md']], ['reopened', ['README.md']], ['synchronize', ['counterfact.yml']], ['edited', ['counterfact.yml']], ['closed', ['.github/workflows/counterfact.yml']]]) {
    const payload = structuredClone(fixture); payload.action = action;
    const { fetch, calls } = reportingFetch();
    assertSkipped(await setupGate(t, { payload, github: createFakeGitHub({ pullFiles }), fetch }), [
      ['notice', 'Counterfact checks once a day, on a /counterfact comment, or when the workflow is started by hand, so it ignored this pull_request event.'],
    ]);
    assert.deepEqual(calls, []);
  }
});

for (const fixture of ['schedule', 'dispatch-daily', 'dispatch-pr', 'comment-request', 'push']) {
  test(`${fixture} retains its outputs and messages with reporting enabled`, async t => {
    const before = await runGate(t, { fixture });
    const { fetch, calls } = reportingFetch();
    const after = await runGate(t, { fixture, fetch, env: oidcEnv });
    assert.equal(after.status, before.status);
    assert.deepEqual(after.output, before.output);
    assert.deepEqual(after.messages, before.messages);
    assert.deepEqual(calls, []);
  });
}
