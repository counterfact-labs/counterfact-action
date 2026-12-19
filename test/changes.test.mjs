import test from 'node:test';import assert from 'node:assert/strict';import { changedAgents } from '../src/changes.mjs';
const agents=[{name:'A',files:[{path:'skills/a/SKILL.md'}]},{name:'B',files:[{path:'b.md'}]}];
test('only agents whose files changed, in config order',()=>{assert.deepEqual(changedAgents(agents,['skills/a/SKILL.md','README.md']).map(a=>a.name),['A']);assert.deepEqual(changedAgents(agents,['README.md']),[]);assert.deepEqual(changedAgents(agents,['b.md','skills/a/SKILL.md']).map(a=>a.name),['A','B']);});
