import test from 'node:test';
import assert from 'node:assert/strict';
import { withRetry, retryAfterSeconds } from '../src/retry.mjs';
function clock() { let time = 0; const slept = []; return { slept, now: () => time, sleep: async n => { slept.push(n); time += n; }, advance: n => { time += n; }, random: () => 0.5 }; }
const busy = { kind: 'service', retryable: true };
for (const outcome of [{ kind: 'out_of_runs' }, { kind: 'input' }, { kind: 'ok' }, { kind: 'service', retryable: false }]) test(`does not retry ${JSON.stringify(outcome)}`, async () => {
  const c = clock(); let calls = 0;
  assert.deepEqual(await withRetry(async () => { calls++; return outcome; }, { ...c, deadline: 1500000 }), outcome);
  assert.equal(calls, 1); assert.deepEqual(c.slept, []);
});
test('backoff continues at two minutes until the shared deadline minus reporting margin', async () => {
  const c = clock(), waits = []; let calls = 0;
  await withRetry(async () => { calls++; c.advance(1000); return busy; }, { ...c, deadline: 1500000, onWait: ms => waits.push(ms) });
  assert.deepEqual(c.slept.slice(0, 5), [15000, 30000, 60000, 120000, 120000]);
  assert.ok(calls > 5); assert.ok(c.now() <= 1440000); assert.deepEqual(waits, c.slept);
});
test('returns as soon as service recovers', async () => {
  const c = clock(); let calls = 0;
  assert.deepEqual(await withRetry(async () => ++calls === 3 ? { kind: 'ok' } : busy, { ...c, deadline: 1500000 }), { kind: 'ok' });
  assert.deepEqual(c.slept, [15000, 30000]);
});
for (const [hint, expected] of [[42, 42000], [0, 5000], [99999, 300000]]) test(`honours bounded retryAfterSeconds ${hint}`, async () => {
  const c = clock(); let calls = 0;
  await withRetry(async () => ++calls === 1 ? { ...busy, retryAfterSeconds: hint } : { kind: 'ok' }, { ...c, deadline: 1500000 });
  assert.deepEqual(c.slept, [expected]);
});
test('uses HTTP dates, numeric seconds, and rejects invalid Retry-After', () => {
  const now = Date.parse('2026-12-26T20:00:00Z');
  assert.equal(retryAfterSeconds('Sat, 26 Dec 2026 20:01:00 GMT', now), 60);
  assert.equal(retryAfterSeconds('42', now), 42);
  for (const value of ['garbage', '-1', '', null]) assert.equal(retryAfterSeconds(value, now), undefined);
});
test('a reset beyond the remaining budget skips all waits', async () => {
  const c = clock();
  await withRetry(async () => ({ ...busy, code: 'run_capacity_used', resetsAt: '1970-01-01T02:00:00Z' }), { ...c, deadline: 1500000 });
  assert.deepEqual(c.slept, []);
});
test('does not truncate a requested wait to squeeze in another attempt', async () => {
  const c = clock(); c.advance(1430000); let calls = 0;
  await withRetry(async () => { calls++; return busy; }, { ...c, deadline: 1500000 });
  assert.equal(calls, 1); assert.deepEqual(c.slept, []);
});
test('jitter varies fallback backoff without exceeding the two-minute cap', async () => {
  const times = [];
  for (const random of [() => 0, () => 1]) {
    const c = clock(); let calls = 0;
    await withRetry(async () => ++calls < 6 ? busy : { kind: 'ok' }, { ...c, random, deadline: 1500000 });
    assert.ok(c.slept.every(n => n >= 5000 && n <= 120000)); times.push(c.slept);
  }
  assert.notDeepEqual(times[0], times[1]);
});
test('never starts an attempt when reporting time has already begun', async () => {
  const c = clock(); c.advance(1440000); let calls = 0;
  const result = await withRetry(async () => { calls++; return busy; }, { ...c, deadline: 1500000 });
  assert.equal(calls, 0); assert.equal(result.kind, 'service'); assert.equal(result.retryable, false); assert.equal(result.budgetExhausted, true);
});

test('a retry cut short by the remaining budget never restores an earlier refusal', async () => {
  const c = clock(); let calls = 0;
  const result = await withRetry(async () => ++calls === 1 ? busy : { kind: 'service', retryable: false, budgetExhausted: true }, { ...c, deadline: 1500000 });
  assert.equal(result.retryable, false); assert.equal(calls, 2);
});

test('a single 15-minute timeout is not retried', async () => {
  const c = clock(); let calls = 0;
  const { classify } = await import('../src/cli.mjs');
  const result = await withRetry(async () => { calls++; c.advance(900000); return classify({ exitCode: null, stdout: '', timedOut: true }); }, { ...c, deadline: 1500000 });
  assert.equal(calls, 1); assert.deepEqual(c.slept, []); assert.equal(result.retryable, false);
});

test('a generic outage followed by an explicit capacity refusal honors its Retry-After', async () => {
  const c = clock(), waits = []; let calls = 0;
  const outcomes = [{ ...busy, capacity: false }, { ...busy, code: 'rate_limited', retryAfterSeconds: 300 }, { kind: 'ok' }];
  const result = await withRetry(async () => outcomes[calls++], { ...c, deadline: 1500000, onWait: ms => waits.push(ms) });
  assert.equal(result.kind, 'ok');
  assert.deepEqual(c.slept, [15000, 300000]);
  assert.deepEqual(waits, [300000]);
});

test('a capacity reset beyond the budget stops retries after a generic outage', async () => {
  const c = clock(); let calls = 0;
  const result = await withRetry(async () => ++calls === 1 ? { ...busy, capacity: false }
    : { ...busy, code: 'run_capacity_used', resetsAt: '1970-01-01T02:00:00Z' }, { ...c, deadline: 1500000 });
  assert.equal(result.code, 'run_capacity_used');
  assert.equal(calls, 2);
  assert.deepEqual(c.slept, [15000]);
});

for (const enabled of [true, false]) test(`generic retry at the five-minute boundary can finish at twenty minutes, capacity waiting ${enabled}`, async () => {
  const c = clock(); let calls = 0;
  const result = await withRetry(async () => {
    c.advance(++calls === 1 ? 285000 : 900000);
    return { ...busy, capacity: false };
  }, { ...c, enabled, deadline: 1500000 });
  assert.equal(result.kind, 'service');
  assert.equal(calls, 2);
  assert.deepEqual(c.slept, [15000]);
  assert.equal(c.now(), 1200000);
});

for (const enabled of [true, false]) test(`generic retries cannot start past five minutes, capacity waiting ${enabled}`, async () => {
  const c = clock(); let calls = 0;
  await withRetry(async () => {
    calls++; c.advance(285001); return { ...busy, capacity: false };
  }, { ...c, enabled, deadline: 1500000 });
  assert.equal(calls, 1);
  assert.deepEqual(c.slept, []);
});
