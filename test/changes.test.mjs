import test from 'node:test';import assert from 'node:assert/strict';import { changedAgents } from '../src/changes.mjs';
const agents=[{name:'A',files:[{path:'skills/a/SKILL.md'}]},{name:'B',files:[{path:'b.md'}]}];
test('only agents whose files changed, in config order',()=>{assert.deepEqual(changedAgents(agents,['skills/a/SKILL.md','README.md']).map(a=>a.name),['A']);assert.deepEqual(changedAgents(agents,['README.md']),[]);assert.deepEqual(changedAgents(agents,['b.md','skills/a/SKILL.md']).map(a=>a.name),['A','B']);});

const folderAgents = [{ name: 'A', files: [{ path: 'agents/a', folder: true }] }, { name: 'B', files: [{ path: 'agents/b/prompt.md', role: 'prompt' }] }];
for (const path of ['agents/a/new.py', 'agents/a/sub/new.md', 'agents/a']) test(`a folder change selects the agent: ${path}`, () => {
  assert.deepEqual(changedAgents(folderAgents, [path]).map(a => a.name), ['A']);
});
for (const path of ['agents/ab/new.py', 'agents/a.md', 'agents', 'agents/b/prompt.md/new.py']) test(`folder matching respects path boundaries: ${path}`, () => {
  assert.deepEqual(changedAgents(folderAgents, [path]), []);
});
test('folder and file changes keep config order without duplicate agents', () => {
  assert.deepEqual(changedAgents(folderAgents, ['agents/b/prompt.md', 'agents/a/new.py', 'agents/a/sub/new.md']).map(a => a.name), ['A', 'B']);
});

test('root configuration changes select every configured agent once in config order', () => {
  assert.deepEqual(changedAgents(agents, ['b.md', 'counterfact.yml', 'counterfact.yml']).map(a => a.name), ['A', 'B']);
});

test('nested configuration names and an empty diff do not select unrelated agents', () => {
  assert.deepEqual(changedAgents(agents, ['docs/counterfact.yml', '.github/workflows/counterfact.yml']), []);
  assert.deepEqual(changedAgents(agents, []), []);
});

const config = entries => JSON.stringify({ version: 1, agents: entries });
test('configuration comparison selects added and changed entries plus agents with changed files', () => {
  const c = { name: 'C', files: [{ path: 'c.md', role: 'prompt' }] };
  assert.deepEqual(changedAgents([...agents, c], ['counterfact.yml'], { baseConfig: config(agents), headConfig: config([...agents, c]) }).map(a => a.name), ['C']);
  const changed = [{ ...agents[0], files: [{ path: 'new.md', role: 'prompt' }] }, agents[1]];
  assert.deepEqual(changedAgents(changed, ['counterfact.yml', 'b.md'], { baseConfig: config(agents), headConfig: config(changed) }).map(a => a.name), ['A', 'B']);
});
test('comments, YAML formatting, key order, and agent order do not select unchanged entries', () => {
  const headConfig = '# comment\nversion: 1\nagents:\n  - files: [{path: b.md}]\n    name: B\n  - files: [{path: skills/a/SKILL.md}]\n    name: A\n';
  assert.deepEqual(changedAgents(agents, ['counterfact.yml'], { baseConfig: config(agents), headConfig }), []);
});
test('removing an entry leaves unchanged agents alone and renaming selects the new name', () => {
  assert.deepEqual(changedAgents([agents[0]], ['counterfact.yml'], { baseConfig: config(agents), headConfig: config([agents[0]]) }), []);
  const renamed = [{ ...agents[0], name: 'Renamed' }, agents[1]];
  assert.deepEqual(changedAgents(renamed, ['counterfact.yml'], { baseConfig: config(agents), headConfig: config(renamed) }).map(a => a.name), ['Renamed']);
});
test('missing base config selects all agents', () => {
  const baseConfig = undefined;
  assert.deepEqual(changedAgents(agents, ['counterfact.yml'], { baseConfig, headConfig: config(agents) }), agents);
});
for (const baseConfig of [': [', 'version: 999', 'version: 1\nagents: []']) test(`invalid config cannot silently produce a comparison: ${baseConfig}`, () => {
  assert.throws(() => changedAgents(agents, ['counterfact.yml'], { baseConfig, headConfig: config(agents) }));
});
test('config selection off switch restores file selection including a listed config file', () => {
  assert.deepEqual(changedAgents(agents, ['counterfact.yml'], { configChanges: false }), []);
  assert.deepEqual(changedAgents(agents, ['counterfact.yml', 'b.md'], { configChanges: false }), [agents[1]]);
  const ownConfig = [{ name: 'Config', files: [{ path: 'counterfact.yml', role: 'config' }] }];
  assert.deepEqual(changedAgents(ownConfig, ['counterfact.yml'], { configChanges: false }), ownConfig);
});
