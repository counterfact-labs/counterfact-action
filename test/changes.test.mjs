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
