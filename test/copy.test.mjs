import test from 'node:test';
import assert from 'node:assert/strict';
import { copy, countForm, pacificDate, pacificResetTime } from '../src/copy.mjs';
import { annotate } from '../src/annotate.mjs';
const discussionsHelp = 'Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions';
const failureKinds = [
  'runTimeLimit', 'unavailable', 'dailyUnavailable', 'idTokenPermission', 'signInUnavailable',
  'cliInputError', 'commentPermission', 'issuePermission', 'unavailableWarning', 'cliUnavailable',
  'unexpected', 'commentFailed', 'issueFailed', 'resultUnreadable', 'resultUnreadableComment',
];
test('copy follows the writing rules', () => {
  assert.ok(Object.isFrozen(copy));
  for (const [id, entry] of Object.entries(copy)) {
    const text = typeof entry === 'function' ? entry('sample', 'sample', 'sample') : entry;
    assert.doesNotMatch(text, /\u2014|\u2013|\b(very|really|actually|entirely|simply|just|extremely|highly)\b/i, id);
    if (id !== 'planLink') assert.doesNotMatch(text.replace(` ${discussionsHelp}`, ''), /https?:\/\//, id);
  }
});
test('spec sentences are verbatim', () => {
  assert.equal(copy.unavailable, 'Counterfact was unavailable; this pull request was not checked. ' + discussionsHelp);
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
test('the plan link retains its approved wording', () => assert.equal(copy.planLink('https://console.example/plan'), ' [Choose a plan](https://console.example/plan).'));

for (const id of failureKinds) test(`${id} ends with the Discussions sentence exactly once in annotations`, () => {
  const entry = copy[id];
  const message = typeof entry === 'function' ? entry('A', 'detail') : entry;
  let output = '';
  annotate('warning', message, text => { output += text; });
  assert.ok(output.endsWith(` ${discussionsHelp}\n`), output);
  assert.equal(output.split(discussionsHelp).length - 1, 1);
});

test('other copy, including findings, plan limits, and success, has no Discussions sentence', () => {
  for (const [id, entry] of Object.entries(copy)) {
    if (failureKinds.includes(id)) continue;
    const text = typeof entry === 'function' ? entry('sample', 'sample', 'sample') : entry;
    assert.ok(!text.includes(discussionsHelp), id);
  }
});
