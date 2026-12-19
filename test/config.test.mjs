import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig, ConfigError, assertFilesExist, loadConfig } from '../src/config.mjs';
const good = {version:1, agents:[{name:'A',files:[{path:'./a.md',role:'prompt'}]}]};
const text = x => JSON.stringify(x);
test('parses the spec example and normalizes paths', () => assert.deepEqual(parseConfig(text(good)), {agents:[{name:'A',files:[{path:'a.md',role:'prompt'}]}]}));
const cases = [
 ['YAML','version: [1', /could not be read as YAML: .+ Fix the syntax/],
 ['version',text({...good,version:2}),/version: 1/], ['string version',text({...good,version:'1'}),/version: 1/],
 ['no agents','version: 1\nagents: []',/at least one/], ['null','null',/version: 1/],
 ['unknown top',text({...good,agent:'x'}),/unknown key "agent" in the top level/],
 ['unknown agent',text({version:1,agents:[{...good.agents[0],oops:1}]}),/unknown key "oops"/],
 ['six files',text({version:1,agents:[{name:'A',files:Array(6).fill({path:'a',role:'prompt'})}]}),/lists 6 files/],
 ['duplicate names',text({version:1,agents:[...good.agents,...good.agents]}),/Two agents/],
];
for (const [name,value] of [['empty',''],['newline','a\nb'],['control','a\u0000'],['separator','a\u2028b'],['long','a'.repeat(201)]]) cases.push([name,text({version:1,agents:[{...good.agents[0],name:value}]}),/name of 1 to 200/]);
for (const path of ['/a','../a','x/../a','C:a','a\\b','','.']) cases.push([`path ${path}`,text({version:1,agents:[{name:'A',files:[{path,role:'prompt'}]}]}),/must be relative/]);
cases.push(['role',text({version:1,agents:[{name:'A',files:[{path:'a',role:'system'}]}]}),/role "system"/]);
cases.push(['unknown file',text({version:1,agents:[{name:'A',files:[{path:'a',role:'prompt',x:1}]}]}),/unknown key "x"/]);
cases.push(['duplicate path',text({version:1,agents:[{name:'A',files:[{path:'a',role:'prompt'},{path:'./a',role:'other'}]}]}),/lists a more than once/]);
for (const [label,input,re] of cases) test(`rejects ${label}`,()=>assert.throws(()=>parseConfig(input),e=>e instanceof ConfigError && re.test(e.message)));
test('missing counterfact.yml gives the setup message',async()=>assert.rejects(loadConfig('/w',async()=>{throw Object.assign(new Error(),{code:'ENOENT'});}),ConfigError));
test('assertFilesExist rejects missing files and directories',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cf-config-')); await mkdir(join(dir,'a.md'));
 assert.throws(()=>assertFilesExist(good.agents,dir),/does not exist in this commit/);
 assert.throws(()=>assertFilesExist(good.agents,dir,()=>false),ConfigError);
 await writeFile(join(dir,'ok.md'),'prompt');
 assert.doesNotThrow(()=>assertFilesExist([{name:'A',files:[{path:'ok.md'}]}],dir));
});

test('agent names are trimmed the way the CLI and server trim them', () => {
  const config = parseConfig(text({ version: 1, agents: [{ name: '  Agent ', files: [{ path: 'a.md', role: 'prompt' }] }] }));
  assert.equal(config.agents[0].name, 'Agent');
});

test('names that differ only by outer spaces are duplicates', () => {
  const config = text({ version: 1, agents: [
    { name: 'Agent', files: [{ path: 'a.md', role: 'prompt' }] },
    { name: ' Agent ', files: [{ path: 'b.md', role: 'prompt' }] },
  ] });
  assert.throws(() => parseConfig(config), { name: 'Error', message: 'Two agents in counterfact.yml are named "Agent". Give each agent a different name.' });
});

test('a whitespace-only name is refused as a missing name', () => {
  for (const name of [' ', '\t\t']) {
    assert.throws(() => parseConfig(text({ version: 1, agents: [{ name, files: [{ path: 'a.md', role: 'prompt' }] }] })), /name of 1 to 200/);
  }
});

test('file paths longer than the CLI accepts are refused with the agent named', () => {
  const ok = 'd/'.repeat(255) + 'ab';
  assert.equal(ok.length, 512);
  assert.equal(parseConfig(text({ version: 1, agents: [{ name: 'A', files: [{ path: ok, role: 'prompt' }] }] })).agents[0].files[0].path, ok);
  assert.throws(() => parseConfig(text({ version: 1, agents: [{ name: 'A', files: [{ path: ok + 'c', role: 'prompt' }] }] })),
    { message: 'A file path of agent "A" in counterfact.yml is longer than 512 characters. Shorten the path or move the file.' });
});
