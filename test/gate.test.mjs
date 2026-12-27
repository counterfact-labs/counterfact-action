import test from 'node:test';
import assert from 'node:assert/strict';
import { runGate } from './helpers/gate.mjs';
import { createFakeGitHub } from './helpers/fake-github.mjs';
import { copy } from '../src/copy.mjs';
import { waitingComment } from './helpers/capacity.mjs';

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

for (const fixture of ['comment-other', 'comment-request-uppercase', 'comment-edited', 'comment-by-bot', 'comment-on-issue', 'push', 'pull-request']) {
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
  const { status, output, messages, summary } = await runGate(t, { fixture: 'dispatch-pr-invalid' });
  assert.equal(status, 1);
  assert.equal(output.allowed, 'false');
  assert.equal(output.kind, 'invalid');
  assert.deepEqual(messages, [['error', copy.prNumberInvalid]]);
  assert.ok(summary.includes(copy.prNumberInvalid));
});

test('gate errors fail closed before check concurrency', async t => {
  const github = createFakeGitHub();
  github.permission = async () => { throw Error('offline'); };
  const { status, output, messages, summary } = await runGate(t, { github });
  assert.equal(status, 0);
  assert.equal(output.allowed, 'false');
  assert.equal(output.checkout, 'false');
  assert.equal(github.comments.length, 0);
  assert.equal(messages.length, 2);
  assert.match(messages[0][1], /^Counterfact failure detail: step=gate name=Error at=target\.mjs:\d+$/);
  assert.deepEqual(messages[1], ['warning', copy.unexpected('offline')]);
  assert.ok(summary.includes(copy.unexpected('offline')));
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

for (const mode of ['gate', 'check']) test(`${mode}: automatic dispatch waits until not-before before checkout or check concurrency`, async t => {
  let time = Date.parse('2026-12-26T20:00:00Z'); const sleeps = [];
  const { output, github } = await runGate(t, { fixture: 'dispatch-pr', mode,
    payload: { repository: { default_branch: 'main' }, inputs: { 'pull-request': '7', 'not-before': '2026-12-26T20:15:00Z', 'capacity-attempt': '1' } },
    now: () => time, sleep: async n => { sleeps.push(n); time += n; },
  });
  assert.equal(time, Date.parse('2026-12-26T20:15:00Z')); assert.ok(sleeps.every(n => n <= 60000));
  assert.equal(output.allowed, 'true'); assert.equal(output.checkout, mode === 'check' ? 'true' : 'false');
  assert.ok(github.calls.some(c => c.method === 'getPull'));
});
test('queue or environment delay already past not-before needs no runner sleep', async t => {
  const sleeps = [];
  const { output } = await runGate(t, { fixture: 'dispatch-daily',
    payload: { repository: { default_branch: 'main' }, inputs: { 'not-before': '2026-12-26T20:15:00Z', 'capacity-attempt': '1' } },
    now: () => Date.parse('2026-12-26T20:16:00Z'), sleep: async n => sleeps.push(n),
  });
  assert.equal(output.allowed, 'true'); assert.deepEqual(sleeps, []);
});
for (const inputs of [
  { 'not-before': 'bad' }, { 'capacity-attempt': '-1' }, { 'capacity-attempt': '9' },
  { 'not-before': '2026-12-27T20:15:00Z', 'capacity-attempt': '1' },
]) test(`invalid retry dispatch inputs cannot wait or enter concurrency: ${JSON.stringify(inputs)}`, async t => {
  const sleeps = [];
  const { output, status } = await runGate(t, { fixture: 'dispatch-daily', payload: { repository: { default_branch: 'main' }, inputs }, now: () => Date.parse('2026-12-26T20:00:00Z'), sleep: async n => sleeps.push(n) });
  assert.equal(status, 1); assert.equal(output.allowed, 'false'); assert.deepEqual(sleeps, []);
});
test('a fork retry is rejected before spending runner time waiting', async t => {
  const sleeps = [];
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github: createFakeGitHub({ pull: { number: 7, open: true, fork: true, headSha: 'abc' } }),
    payload: { repository: { default_branch: 'main' }, inputs: { 'pull-request': '7', 'not-before': '2026-12-26T20:15:00Z', 'capacity-attempt': '1' } }, now: () => Date.parse('2026-12-26T20:00:00Z'), sleep: async n => sleeps.push(n),
  });
  assert.equal(output.allowed, 'false'); assert.deepEqual(sleeps, []);
});

test('manual dispatch with null inputs still accepts a daily check', async t => {
  const { output, status } = await runGate(t, { fixture: 'dispatch-daily', payload: { repository: { default_branch: 'main' }, inputs: null } });
  assert.equal(status, 0); assert.equal(output.allowed, 'true'); assert.equal(output.kind, 'daily');
});
for (const mode of ['gate', 'check']) test(`${mode}: capacity off switch skips delayed retries without sleeping`, async t => {
  const sleeps = []; let time = Date.parse('2026-12-26T20:00:00Z');
  const { output } = await runGate(t, { fixture: 'dispatch-pr', mode, env: { CF_ACTION_CAPACITY_WAIT: 'false' },
    payload: { repository: { default_branch: 'main' }, inputs: { 'pull-request': '7', 'not-before': '2026-12-26T20:15:00Z', 'capacity-attempt': '1' } },
    now: () => time, sleep: async n => { time += n; sleeps.push(n); },
  });
  assert.equal(output.allowed, 'false'); assert.deepEqual(sleeps, []);
});
for (const change of ['closed', 'head']) test(`PR ${change} during the gate wait skips checkout`, async t => {
  const pull = { number: 7, open: true, headSha: 'abc123456789', fork: false };
  const github = createFakeGitHub({ pull }); let time = Date.parse('2026-12-26T20:00:00Z');
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github,
    payload: { repository: { default_branch: 'main' }, inputs: { 'pull-request': '7', 'not-before': '2026-12-26T20:15:00Z', 'capacity-attempt': '1' } },
    now: () => time, sleep: async n => { time += n; if (change === 'closed') pull.open = false; else pull.headSha = 'new-sha'; },
  });
  assert.equal(output.allowed, 'false'); assert.equal(output.checkout, 'false');
});

const requestEnv = { GITHUB_RUN_ID: '1100', GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/counterfact.yml@refs/heads/main' };
function requestHistory() {
  const github = createFakeGitHub();
  const runs = [{ id: 1000, number: 10, title: 'Counterfact issue_comment 7 100', event: 'issue_comment', createdAt: '2026-12-26T19:00:00Z' }];
  const jobs = new Map();
  github.getWorkflowRun = async id => runs.find(run => String(run.id) === String(id));
  github.listWorkflowRuns = async () => runs;
  github.listWorkflowRunJobs = async id => jobs.get(id) ?? [];
  return { github, runs, jobs };
}
const retryPayload = { repository: { default_branch: 'main' }, inputs: { 'pull-request': '7', 'not-before': '2026-12-26T20:15:00Z', 'capacity-attempt': '1', 'capacity-request': '1000:abc123456789' } };
for (const newer of ['running', 'finished', 'manual', 'pending']) test(`delayed retry cannot supersede a newer ${newer} PR request`, async t => {
  const { github, runs, jobs } = requestHistory(); let time = Date.parse('2026-12-26T20:00:00Z');
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload,
    now: () => time, sleep: async n => {
      time += n;
      if (runs.length === 1) {
        runs.push({ id: 1200, number: 12, title: newer === 'manual' ? 'Counterfact workflow_dispatch 7 manual' : 'Counterfact issue_comment 7 102', event: newer === 'manual' ? 'workflow_dispatch' : 'issue_comment' });
        if (newer !== 'pending') jobs.set(1200, [{ name: 'check', conclusion: newer === 'finished' ? 'success' : null }]);
      }
    },
  });
  assert.equal(output.allowed, 'false'); assert.equal(output.checkout, 'false'); assert.equal(github.comments.length, 0);
});
for (const newer of ['none', 'rejected', 'other PR', 'automatic retry', 'manual daily', 'automatic daily']) test(`an unchanged delayed PR retry ignores ${newer} requests`, async t => {
  const { github, runs, jobs } = requestHistory();
  if (newer !== 'none') {
    const title = newer === 'manual daily' || newer === 'automatic daily' ? 'Counterfact workflow_dispatch daily manual' : newer === 'other PR' ? 'Counterfact issue_comment 8 102' : newer === 'automatic retry' ? 'Counterfact workflow_dispatch 7 1000:abc123456789' : 'Counterfact issue_comment 7 102';
    runs.push({ id: 1200, number: 12, title, event: newer.includes('daily') || newer === 'automatic retry' ? 'workflow_dispatch' : 'issue_comment' });
    jobs.set(1200, [{ name: 'check', conclusion: 'skipped' }]);
  }
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'true'); assert.equal(github.comments.length, 0);
});
test('overlapping gates cannot replace the history of a newer accepted request', async t => {
  const { github, runs, jobs } = requestHistory();
  const gates = [10, 12].map(number => runGate(t, { github, env: { ...requestEnv, GITHUB_RUN_ID: String(number * 100) } }));
  runs.push({ id: 1200, number: 12, title: 'Counterfact issue_comment 7 102', event: 'issue_comment' });
  jobs.set(1200, [{ name: 'check', conclusion: 'success' }]);
  assert.ok((await Promise.all(gates)).every(result => result.output.allowed === 'true'));
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'false'); assert.equal(github.comments.length, 0);
});
for (const changed of ['head before wait', 'missing identity', 'unknown run title', 'unavailable history']) test(`a retry fails closed with ${changed}`, async t => {
  const { github, runs } = requestHistory(); const payload = structuredClone(retryPayload);
  if (changed === 'head before wait') payload.inputs['capacity-request'] = '1000:old-sha';
  if (changed === 'missing identity') delete payload.inputs['capacity-request'];
  if (changed === 'unknown run title') runs.push({ id: 1200, number: 12, title: 'Counterfact', event: 'workflow_dispatch' });
  if (changed === 'unavailable history') github.listWorkflowRuns = async () => { throw Error('offline'); };
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload, now: () => Date.parse('2026-12-26T20:16:00Z'), sleep: async () => {} });
  assert.equal(output.allowed, 'false'); assert.equal(output.checkout, 'false');
});

for (const method of ['getWorkflowRun', 'listWorkflowRuns', 'listWorkflowRunJobs']) test(`a temporary ${method} failure does not cancel the waiting PR retry`, async t => {
  const { github, runs, jobs } = requestHistory();
  runs.push({ id: 1200, number: 12, title: 'Counterfact issue_comment 7 102', event: 'issue_comment' });
  jobs.set(1200, [{ name: 'check', conclusion: 'skipped' }]);
  const read = github[method]; let attempts = 0; const sleeps = [];
  github[method] = async (...args) => {
    if (++attempts === 1) throw Object.assign(Error('temporarily unavailable'), { status: 503 });
    return read(...args);
  };
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload,
    now: () => Date.parse('2026-12-26T20:16:00Z'), sleep: async n => sleeps.push(n),
  });
  assert.equal(output.allowed, 'true');
  assert.equal(attempts, 2);
  assert.deepEqual(sleeps, [1000]);
});

for (const mode of ['gate', 'check']) for (const change of ['head before wait', 'head during wait', 'closed during wait', 'history unavailable', 'history forbidden']) test(`${mode}, ${change}: the stopped retry replaces its promise in the existing PR comment`, async t => {
  const { github } = requestHistory();
  github.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  const pull = { number: 7, open: true, headSha: change === 'head before wait' ? 'new-sha' : 'abc123456789', fork: false };
  github.getPull = async () => pull;
  let attempts = 0;
  if (change.startsWith('history')) github.listWorkflowRuns = async () => {
    attempts++; throw Object.assign(Error('offline'), { status: change === 'history forbidden' ? 403 : 503 });
  };
  let time = Date.parse('2026-12-26T20:00:00Z');
  const { output, messages } = await runGate(t, { fixture: 'dispatch-pr', github, mode, env: requestEnv, payload: retryPayload,
    now: () => time, sleep: async n => { time += n; if (change === 'head during wait') pull.headSha = 'new-sha'; if (change === 'closed during wait') pull.open = false; },
  });
  assert.equal(output.allowed, 'false');
  assert.equal(github.comments.length, 1);
  const body = github.comments[0].body;
  assert.doesNotMatch(body, /will start automatically/);
  assert.match(body, /Earlier findings stay visible/);
  assert.equal(body.split('The findings below are from the last check that ran.').length - 1, 1);
  assert.match(body, change.startsWith('head') ? /retry stopped because the pull request changed commits/ : change.startsWith('history') ? /retry stopped because GitHub's workflow history could not be verified/ : /Pull request 7 is closed/);
  if (change === 'closed during wait') assert.equal(messages.filter(([kind, message]) => kind === 'notice' && message.includes('is closed')).length, 1);
  if (change.startsWith('history')) assert.equal(attempts, change === 'history forbidden' ? 1 : 3);
});

test('a stopped old retry cannot replace a newer request comment', async t => {
  const { github } = requestHistory();
  const body = waitingComment('1200:abc123456789');
  github.comments.push({ id: 7, userType: 'Bot', body });
  github.getPull = async () => ({ number: 7, open: true, headSha: 'new-sha', fork: false });
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'false');
  assert.equal(github.comments[0].body, body);
});

test('a newer accepted request stays superseding after a rejected rerun', async t => {
  const { github, runs, jobs } = requestHistory();
  runs.push({ id: 1200, number: 12, title: 'Counterfact issue_comment 7 102', event: 'issue_comment' });
  jobs.set(1200, [{ name: 'check', conclusion: 'skipped' }, { name: 'check', conclusion: 'success' }]);
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'false');
});
test('truncated workflow history cannot authorize an old retry', async t => {
  const { github } = requestHistory(); github.listWorkflowRuns = async () => [];
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'false');
});

for (const rerun of ['origin', 'automatic retry']) test(`a manual rerun of the ${rerun} stops its queued PR retry`, async t => {
  const { github, runs } = requestHistory();
  if (rerun === 'origin') runs[0].attempt = 2;
  else runs.push({ id: 1050, number: 11, title: 'Counterfact workflow_dispatch 7 1000:abc123456789', event: 'workflow_dispatch', attempt: 2 });
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'false'); assert.equal(output.checkout, 'false');
});

for (const mode of ['gate', 'check']) for (const lookup of ['first', 'after wait']) for (const status of [503, undefined]) test(`${mode}: retries a temporary ${lookup} PR lookup failure (${status ?? 'network'})`, async t => {
  const { github } = requestHistory();
  const body = waitingComment('1000:abc123456789');
  github.comments.push({ id: 7, userType: 'Bot', body });
  const getPull = github.getPull; let attempts = 0; const sleeps = [];
  github.getPull = async (...args) => {
    if (++attempts === (lookup === 'first' ? 1 : 2)) throw Object.assign(Error('offline'), { status });
    return getPull(...args);
  };
  const { output } = await runGate(t, { fixture: 'dispatch-pr', mode, github, env: requestEnv, payload: retryPayload,
    now: () => Date.parse('2026-12-26T20:16:00Z'), sleep: async n => sleeps.push(n),
  });
  assert.equal(output.allowed, 'true');
  assert.equal(attempts, 3);
  assert.deepEqual(sleeps, [1000]);
  assert.equal(github.comments[0].body, body);
});

for (const mode of ['gate', 'check']) for (const status of [403, 503]) test(`${mode}: a failed first PR lookup clears the retry promise (${status})`, async t => {
  const { github } = requestHistory();
  github.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  let attempts = 0;
  github.getPull = async () => { attempts++; throw Object.assign(Error('offline'), { status }); };
  const { output } = await runGate(t, { fixture: 'dispatch-pr', mode, github, env: requestEnv, payload: retryPayload,
    now: () => Date.parse('2026-12-26T20:16:00Z'), sleep: async () => {},
  });
  assert.equal(output.allowed, 'false');
  assert.equal(attempts, status === 403 ? 1 : 3);
  assert.equal(github.comments.length, 1);
  assert.doesNotMatch(github.comments[0].body, /will start automatically|capacity-request:/);
  assert.match(github.comments[0].body, /GitHub could not load the pull request/);
  assert.match(github.comments[0].body, /No further retry is scheduled for this request/);
  assert.match(github.comments[0].body, /Earlier findings stay visible/);
});

for (const mode of ['gate', 'check']) test(`${mode}: disabling capacity waiting clears a queued PR retry promise`, async t => {
  const { github } = requestHistory(); const sleeps = [];
  github.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  const { output } = await runGate(t, { fixture: 'dispatch-pr', mode, github, env: { ...requestEnv, CF_ACTION_CAPACITY_WAIT: 'false' }, payload: retryPayload,
    now: () => Date.parse('2026-12-26T20:00:00Z'), sleep: async n => sleeps.push(n),
  });
  assert.equal(output.allowed, 'false');
  assert.deepEqual(sleeps, []);
  assert.doesNotMatch(github.comments[0].body, /will start automatically|capacity-request:/);
  assert.match(github.comments[0].body, /capacity waiting was disabled/);
  assert.match(github.comments[0].body, /Earlier findings stay visible/);
});

for (const newer of ['running', 'finished', 'manual', 'pending']) test(`a newer ${newer} request replaces the old promise without claiming a history failure`, async t => {
  const { github, runs, jobs } = requestHistory();
  github.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  runs.push({ id: 1200, number: 12, title: newer === 'manual' ? 'Counterfact workflow_dispatch 7 manual' : 'Counterfact issue_comment 7 102', event: newer === 'manual' ? 'workflow_dispatch' : 'issue_comment' });
  if (newer !== 'pending') jobs.set(1200, [{ name: 'check', conclusion: newer === 'finished' ? 'success' : null }]);
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'false');
  assert.equal(github.comments.length, 1);
  assert.doesNotMatch(github.comments[0].body, /history could not be verified|will start automatically|capacity-request:/);
  assert.match(github.comments[0].body, /A newer request replaced this automatic retry/);
  assert.match(github.comments[0].body, /Earlier findings stay visible/);
});

for (const number of ['#12', 'oops', '0', '12345678901', ' 7', '7 ', '7 extra']) test(`an invalid manual PR target ${JSON.stringify(number)} does not supersede a waiting retry`, async t => {
  const { github, runs } = requestHistory();
  runs.push({ id: 1200, number: 12, title: `Counterfact workflow_dispatch ${number} manual`, event: 'workflow_dispatch' });
  const { output } = await runGate(t, { fixture: 'dispatch-pr', github, env: requestEnv, payload: retryPayload, now: () => Date.parse('2026-12-26T20:16:00Z') });
  assert.equal(output.allowed, 'true');
});

for (const mode of ['gate', 'check']) test(`${mode}: invalid retry inputs replace the waiting promise`, async t => {
  const { github } = requestHistory(); const sleeps = [];
  github.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  const payload = structuredClone(retryPayload); payload.inputs['not-before'] = 'invalid';
  const { status, output } = await runGate(t, { fixture: 'dispatch-pr', mode, github, env: requestEnv, payload,
    now: () => Date.parse('2026-12-26T20:00:00Z'), sleep: async n => sleeps.push(n),
  });
  assert.equal(status, 1);
  assert.equal(output.allowed, 'false');
  assert.deepEqual(sleeps, []);
  assert.doesNotMatch(github.comments[0].body, /will start automatically|capacity-request:/);
  assert.match(github.comments[0].body, /retry inputs were invalid/);
  assert.match(github.comments[0].body, /Earlier findings stay visible/);
});


test('an accepted comment request immediately acknowledges its commit and workflow run in the results comment', async t => {
  const github = createFakeGitHub();
  const env = { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'owner/repo', GITHUB_RUN_ID: '1234' };
  const { output } = await runGate(t, { github, env });
  assert.equal(output.allowed, 'true'); assert.equal(github.comments.length, 1);
  const body = github.comments[0].body;
  assert.match(body, /commit `abc1234`.*running/);
  assert.ok(body.includes('[workflow run](https://github.com/owner/repo/actions/runs/1234)'));
});

test('gate failures redact credentials before and after Markdown escaping', async t => {
  const github = createFakeGitHub();
  const token = 'ghs_sensitive_token';
  github.permission = async () => { throw Error(`offline ${token}`); };
  const result = await runGate(t, { github, env: { CF_ACTION_GITHUB_TOKEN: token } });
  assert.ok(result.summary.includes('[redacted]'));
  assert.ok(!result.summary.replaceAll('\\', '').includes(token));
  assert.ok(!JSON.stringify(result.messages).includes(token));
});

const runningEnv = { GITHUB_REPOSITORY: 'owner/repo', GITHUB_RUN_ID: '1234' };
for (const failure of ['closed', 'lookup']) test(`the second gate clears the running reply after ${failure}`, async t => {
  const github = createFakeGitHub();
  await runGate(t, { github, env: runningEnv });
  if (failure === 'closed') github.getPull = async () => ({ open: false, number: 7 });
  else github.getPull = async () => { throw Error('offline'); };
  const result = await runGate(t, { mode: 'check', github, env: runningEnv, sleep: async () => {} });
  assert.equal(result.output.allowed, 'false');
  assert.doesNotMatch(github.comments[0].body, /is running/);
  assert.match(github.comments[0].body, /stopped|closed/);
});

test('a temporary running acknowledgement failure is retried before continuing', async t => {
  const github = createFakeGitHub(); const create = github.createIssueComment; let writes = 0;
  github.createIssueComment = async (...args) => { if (++writes === 1) throw Object.assign(Error('offline'), { status: 503 }); return create(...args); };
  const result = await runGate(t, { github, env: runningEnv, sleep: async () => {} });
  assert.equal(result.output.allowed, 'true'); assert.equal(writes, 2);
  assert.equal(result.summary, '');
});

test('an unavailable acknowledgement says the check is continuing', async t => {
  const github = createFakeGitHub();
  github.createIssueComment = async () => { throw Object.assign(Error('offline'), { status: 503 }); };
  const result = await runGate(t, { github, env: runningEnv, sleep: async () => {} });
  assert.equal(result.output.allowed, 'true');
  assert.match(result.summary, /check is continuing/);
  assert.doesNotMatch(result.summary, /did not run|checked this pull request/);
});

test('disabling running comments retains the previous silent accepted gate exactly', async t => {
  const github = createFakeGitHub();
  const result = await runGate(t, { github, env: { ...runningEnv, CF_ACTION_RUNNING_COMMENT: 'false' } });
  assert.equal(result.status, 0); assert.equal(result.output.allowed, 'true');
  assert.deepEqual(github.comments, []); assert.deepEqual(result.messages, []); assert.equal(result.summary, '');
});

for (const status of [403, 503]) for (const method of ['listIssueComments', 'updateIssueComment']) test(`gate cleanup ${method} HTTP ${status} warns without failing`, async t => {
  const github = createFakeGitHub();
  await runGate(t, { github, env: runningEnv });
  const before = github.comments[0].body;
  github.getPull = async () => ({ open: false, number: 7 });
  github[method] = async () => { throw Object.assign(Error('offline'), { status }); };
  const sleeps = [];
  const result = await runGate(t, { mode: 'check', github, env: runningEnv, sleep: async ms => sleeps.push(ms) });
  assert.equal(result.output.allowed, 'false'); assert.equal(result.status, 0);
  assert.equal(github.comments[0].body, before);
  assert.deepEqual(sleeps, status === 403 ? [] : [1000, 2000]);
  assert.equal(result.messages.filter(([kind]) => kind === 'warning').length, 1);
  for (const text of [JSON.stringify(result.messages), result.summary]) {
    assert.match(text, /could not verify its running comment/);
    assert.doesNotMatch(text, /stopped before posting its results|Action encountered an error/);
  }
});
