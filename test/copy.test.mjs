import test from 'node:test';
import assert from 'node:assert/strict';
import { copy, countForm, pacificDate, pacificResetTime } from '../src/copy.mjs';
test('copy follows the writing rules', () => {
  assert.ok(Object.isFrozen(copy));
  for (const [id, entry] of Object.entries(copy)) {
    const text = typeof entry === 'function' ? entry('sample', 'sample', 'sample') : entry;
    assert.doesNotMatch(text, /\u2014|\u2013|\b(very|really|actually|entirely|simply|just|extremely|highly)\b/i, id);
    if (id !== 'planLink') assert.doesNotMatch(text, /https?:\/\//, id);
  }
});
test('spec sentences are verbatim', () => {
  assert.equal(copy.unavailable, 'Counterfact was unavailable; this pull request was not checked.');
  assert.equal(copy.noNew, "No new problems found in the agent's files.");
  assert.equal(copy.noAgentFiles, 'No agent files changed');
  assert.equal(copy.issueTitle, 'Counterfact: agent check');
});
test('count forms and Oxford comma', () => {
  assert.equal(countForm(1, 'one', 'many'), 'one');
  assert.equal(copy.failOnNew(1), 'This pull request adds 1 new Counterfact finding, and fail-on-new is true.');
  assert.match(copy.failOnNew(2), /adds 2 new Counterfact findings,/);
  assert.match(copy.configRole('a.md', 'X', 'bad'), /prompt, tools, model-calling code, config, or other\./);
});
test('Pacific dates', () => {
  assert.equal(pacificDate('2026-12-19T03:00:00Z'), 'December 18, 2026');
  assert.equal(pacificResetTime('2027-01-01T08:00:00Z'), 'January 1 at 12:00 AM');
});
test('the plan link is the only link template', () => assert.equal(copy.planLink('https://console.example/plan'), ' The account owner can upgrade on the [plan page](https://console.example/plan).'));
test('out-of-runs reasons by code', () => {
  assert.equal(copy.notCheckedReason('daily_run_limit'), "the account has used today's Counterfact run.");
  assert.equal(copy.notCheckedReason('beta_daily_limit'), "the account's daily Counterfact limit was reached.");
  assert.equal(copy.notCheckedReason('runs_exhausted'), 'the account has used all its Counterfact runs for this period.');
  assert.equal(copy.notCheckedReason('unknown'), 'the account has used all its Counterfact runs for this period.');
});
