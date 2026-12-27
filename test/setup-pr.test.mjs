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

function reportingFetch({ tokenStatus = 200, tokenBody = { value: 'identity-token' }, reportStatus = 204, failAt, timeoutAt } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    assert.ok(init.signal instanceof AbortSignal);
    const tokenRequest = url.startsWith('https://pipelines.example.test/');
    if (tokenRequest && timeoutAt === 'token-body') return new Response(new ReadableStream({
      start(controller) { controller.error(new DOMException('request timed out', 'TimeoutError')); },
    }));
    if (timeoutAt === (tokenRequest ? 'token' : 'report')) throw new DOMException('request timed out', 'TimeoutError');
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
  const validated = result.github.calls.some(call => call.method === 'getFileContent');
  assert.deepEqual(result.messages.filter(([kind]) => kind !== 'log'), messages);
  assert.equal(result.github.comments.length, validated ? 1 : 0);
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

test('changed-file lookup errors fail setup validation visibly without requesting a token', async t => {
  const github = createFakeGitHub();
  github.listPullFiles = async () => { throw Error('cannot list files\n::warning::private'); };
  const { fetch, calls } = reportingFetch();
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'cf-setup-summary-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const summary = join(dir, 'summary');
  const result = await setupGate(t, { github, fetch, env: { ...oidcEnv, GITHUB_STEP_SUMMARY: summary } });
  assert.equal(result.status, 1);
  assert.equal(result.output.allowed, 'false');
  assert.equal(result.output.checkout, 'false');
  assert.equal(github.comments.length, 1);
  assert.match(github.comments[0].body, /could not validate setup.*GitHub/);
  assert.match(await readFile(summary, 'utf8'), /Run this workflow again to validate setup/);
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


for (const [config, entries, problem] of [
  ['version: 999', [], /version: 1/],
  ['version: 1\nagents:\n  - name: A\n    files:\n      - path: missing.md\n        role: prompt\n', [], /missing.md.*does not exist/],
  ['version: 1\nagents:\n  - name: A\n    files:\n      - path: agents\n', [{ path: 'agents', type: 'tree', mode: '040000' }, { path: 'agents/prompt.md', type: 'blob', mode: '100644' }], null],
]) for (const mode of ['gate', 'check']) test(`${mode}: setup PR validates configuration and paths without analysis: ${problem ?? 'valid'}`, async t => {
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
  github.getFileContent = async (path, ref) => { assert.equal(path, 'counterfact.yml'); assert.equal(ref, 'setup-head'); return config; };
  github.statPath = async (path, ref) => { assert.equal(ref, 'setup-head'); const entry = entries.find(e => e.path === path); if (!entry) throw Object.assign(Error('Missing path'), { status: 404 }); return { isDirectory: () => entry.type === 'tree', isFile: () => entry.type === 'blob', isSymbolicLink: () => false }; };
  github.listDirectory = async () => [];
  const { fetch } = reportingFetch();
  const result = await setupGate(t, { github, fetch, mode });
  assert.equal(result.status, problem ? 1 : 0);
  assert.equal(result.output.allowed, 'false'); assert.equal(result.output.checkout, 'false');
  assert.equal(github.comments.length, 1);
  const body = github.comments[0].body;
  assert.match(body, problem ?? /setup looks right/);
  assert.match(body, problem ? /counterfact.yml/ : /first check with this configuration runs after merge/);
  if (!problem) assert.ok(body.includes('Counterfact setup looks right. The first check with this configuration runs after merge. If it does not start by itself, run `gh workflow run counterfact.yml`.'));
  await setupGate(t, { github, fetch, mode }); assert.equal(github.comments.length, 1);
});
for (const [scenario, message, requests] of [
  [{}, 'Counterfact setup pull request report was sent and accepted.', 2],
  [{ reportStatus: 503 }, 'Counterfact setup pull request report was not accepted because the service returned HTTP 503.', 2],
  [{ failAt: 'report' }, 'Counterfact setup pull request report was not accepted because the report request failed.', 2],
  [{ timeoutAt: 'report' }, 'Counterfact setup pull request report was not accepted because the request timed out.', 2],
  [{ env: { ...oidcEnv, CF_SETUP_PR_REPORT: '0' } }, 'Counterfact setup pull request report was not sent because setup reporting is disabled.', 0],
  [{ env: {} }, 'Counterfact setup pull request report was not sent because id-token: write permission is missing.', 0],
  [{ filesUnavailable: true }, 'Counterfact setup pull request report was not sent because the setup pull request files could not be read.', 0],
  [{ failAt: 'token' }, 'Counterfact setup pull request report was not sent because the identity token request failed.', 1],
  [{ tokenStatus: 403 }, 'Counterfact setup pull request report was not sent because the identity token request failed.', 1],
  [{ tokenBody: {} }, 'Counterfact setup pull request report was not sent because the identity token request failed.', 1],
  [{ timeoutAt: 'token' }, 'Counterfact setup pull request report was not sent because the identity token request timed out.', 1],
  [{ timeoutAt: 'token-body' }, 'Counterfact setup pull request report was not sent because the identity token request timed out.', 1],
]) test(`setup reporting logs one safe outcome: ${message}`, async t => {
  const { env = oidcEnv, filesUnavailable, ...options } = scenario;
  const { fetch, calls } = reportingFetch(options);
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
  if (filesUnavailable) github.listPullFiles = async () => { throw Error('files unavailable'); };
  const result = await setupGate(t, { fetch, env, github, sleep: async () => {} });
  const logs = result.messages.filter(([kind, text]) => kind === 'log' && /setup pull request report/.test(text));
  assert.deepEqual(logs, [['log', message]]);
  assert.equal(calls.length, requests);
  assert.doesNotMatch(JSON.stringify(result.messages), /identity-token|runner-bearer/);
});

for (const kind of ['large repository', 'symlink', 'temporary read']) test(`setup validates each listed path: ${kind}`, async t => {
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
  let reads = 0;
  github.statPath = async (path, ref) => {
    assert.equal(path, 'prompt.md'); assert.equal(ref, 'setup-head');
    if (++reads === 1 && kind === 'temporary read') throw Object.assign(Error('offline'), { status: 503 });
    return { isDirectory: () => false, isFile: () => true };
  };
  const result = await setupGate(t, { github, env: { CF_SETUP_PR_REPORT: '0' }, sleep: async () => {} });
  assert.equal(result.status, 0); assert.equal(reads, kind === 'temporary read' ? 2 : 1);
  assert.match(github.comments[0].body, /setup looks right/);
});

test('reopened setup validation preserves the findings already in the results comment', async t => {
  const { renderComment } = await import('../src/render.mjs');
  const { report } = await import('./helpers/outcomes.mjs');
  const body = renderComment({ shortSha: 'abc1234', branch: 'main', agents: [await report('pr-new-and-fixed')] });
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'], comments: [{ id: 7, userType: 'Bot', body }] });
  const payload = structuredClone(fixture); payload.action = 'reopened';
  const result = await setupGate(t, { github, payload, env: { CF_SETUP_PR_REPORT: '0' } });
  assert.equal(result.status, 0);
  assert.match(github.comments[0].body, /setup looks right/);
  assert.match(github.comments[0].body, /Approval is missing/);
});

test('disabling setup validation restores the silent setup skip without changing reporting', async t => {
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
  const { fetch, calls } = reportingFetch();
  const result = await setupGate(t, { github, fetch, env: { ...oidcEnv, CF_ACTION_SETUP_VALIDATION: 'false' } });
  assert.equal(result.status, 0); assert.equal(result.output.allowed, 'false');
  assert.deepEqual(github.comments, []); assert.equal(result.summary, '');
  assert.equal(calls.length, 2);
  assert.deepEqual(github.calls.map(call => call.method), ['listPullFiles']);
});

test('setup rejects a listed folder that expands past 200 files', async t => {
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
  github.getFileContent = async () => 'version: 1\nagents:\n  - name: A\n    files:\n      - path: prompts\n';
  github.statPath = async () => ({ isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false });
  github.listDirectory = async () => Array.from({ length: 201 }, (_, i) => ({ name: `${i}.md`, isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false }));
  const result = await setupGate(t, { github, env: { CF_SETUP_PR_REPORT: '0' } });
  assert.equal(result.status, 1); assert.match(github.comments[0].body, /more than 200 files/);
});

for (const step of ['lookup', 'write']) test(`setup validation retries a temporary comment ${step} failure`, async t => {
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
  const method = step === 'lookup' ? 'listIssueComments' : 'createIssueComment';
  const original = github[method], sleeps = [];
  let attempts = 0;
  github[method] = async (...args) => { if (++attempts < 3) throw Object.assign(Error('offline'), { status: 503 }); return original(...args); };
  const result = await setupGate(t, { github, env: { CF_SETUP_PR_REPORT: '0' }, sleep: async ms => sleeps.push(ms) });
  assert.equal(result.status, 0); assert.deepEqual(sleeps, [1000, 2000]);
  assert.equal(github.comments.length, 1); assert.match(github.comments[0].body, /setup looks right/);
  assert.equal(result.messages.filter(([kind]) => kind === 'error').length, 0);
});

test('setup gives an actionable correction when a folder reaches the GitHub listing limit', async t => {
  const { createGitHub } = await import('../src/github.mjs');
  const config = 'version: 1\nagents:\n  - name: A\n    files:\n      - path: prompts\n';
  const files = createGitHub({ repo: 'owner/repo', token: 'test', fetch: async url => Response.json(url.includes('/contents/counterfact.yml?')
    ? { type: 'file', encoding: 'base64', content: Buffer.from(config).toString('base64') }
    : Array.from({ length: 1000 }, (_, i) => ({ name: `${i}.md`, type: 'file' }))) });
  const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] }), sleeps = [];
  for (const method of ['getFileContent', 'statPath', 'listDirectory']) github[method] = files[method];
  const result = await setupGate(t, { github, env: { CF_SETUP_PR_REPORT: '0' }, sleep: async ms => sleeps.push(ms) });
  assert.equal(result.status, 1); assert.deepEqual(sleeps, []);
  for (const text of [github.comments[0].body, result.summary]) {
    assert.match(text, /folder.*prompts.*1,000-entry limit/);
    assert.match(text, /List individual files or smaller folders in counterfact.yml/);
    assert.doesNotMatch(text, /Run this workflow again to validate setup/);
  }
});
