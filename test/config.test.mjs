import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig, ConfigError, assertFilesExist, loadConfig } from '../src/config.mjs';
const good = {version:1, agents:[{name:'A',files:[{path:'./a.md',role:'prompt'}]}]};
const text = x => JSON.stringify(x);
// CI-45: the parser's first line ends with a colon before its code excerpt, so the sentence must end cleanly before the next one starts.
test('a YAML error reads as one sentence before "Fix the syntax"', () => {
  assert.throws(() => parseConfig('version: 1\nagents: [1\n'), error => error instanceof ConfigError
    && error.message === 'counterfact.yml could not be read as YAML: Flow sequence in block collection must be sufficiently indented and end with a ] at line 3, column 1. Fix the syntax, then run the check again.');
});
test('parses the spec example and normalizes paths', () => assert.deepEqual(parseConfig(text(good)), {agents:[{name:'A',files:[{path:'a.md',role:'prompt'}]}]}));
const cases = [
 ['YAML','version: [1', /could not be read as YAML: .+ Fix the syntax/],
 ['version',text({...good,version:2}),/version: 1/], ['string version',text({...good,version:'1'}),/version: 1/],
 ['no agents','version: 1\nagents: []',/at least one/], ['null','null',/version: 1/],
 ['unknown top',text({...good,agent:'x'}),/unknown key "agent" in the top level/],
 ['unknown agent',text({version:1,agents:[{...good.agents[0],oops:1}]}),/unknown key "oops"/],
 ['duplicate names',text({version:1,agents:[...good.agents,...good.agents]}),/Two agents/],
];
for (const [name,value] of [['empty',''],['newline','a\nb'],['control','a\u0000'],['separator','a\u2028b'],['long','a'.repeat(201)]]) cases.push([name,text({version:1,agents:[{...good.agents[0],name:value}]}),/name of 1 to 200/]);
for (const path of ['/a','../a','x/../a','C:a','a\\b','','.','./','././']) cases.push([`path ${path}`,text({version:1,agents:[{name:'A',files:[{path,role:'prompt'}]}]}),/must be relative/]);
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

test('a folder entry needs no role and ignores a supplied role', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cf-folders-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'agents'));
  for (const role of [undefined, 'prompt', 'ignored']) {
    const config = parseConfig(text({ version: 1, agents: [{ name: 'A', files: [{ path: './agents/', role }] }] }), root);
    assert.deepEqual(config, { agents: [{ name: 'A', files: [{ path: 'agents', folder: true }] }] });
    assert.doesNotThrow(() => assertFilesExist(config.agents, root));
  }
});

for (const n of [6, 200]) test(`an agent with ${n} file entries is valid`, () => {
  const files = Array.from({ length: n }, (_, i) => ({ path: `${i}.md`, role: 'prompt' }));
  assert.deepEqual(parseConfig(text({ version: 1, agents: [{ name: 'A', files }] })), { agents: [{ name: 'A', files }] });
});

for (const n of [0, 201]) test(`${n} entries fail with the new limit message`, () => {
  const files = Array.from({ length: n }, (_, i) => ({ path: `${i}.md`, role: 'prompt' }));
  assert.throws(() => parseConfig(text({ version: 1, agents: [{ name: 'A', files }] })), {
    message: `Agent "A" in counterfact.yml lists ${n} files and folders. An agent can list 1 to 200 files and folders.`,
  });
});

test('a missing folder fails with configFileMissing', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cf-missing-folder-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const message = 'Agent "A" lists agents, but that file does not exist in this commit. Update counterfact.yml to match the agent\'s files.';
  assert.throws(() => parseConfig(text({ version: 1, agents: [{ name: 'A', files: [{ path: 'agents' }] }] }), root), { message });
  assert.throws(() => assertFilesExist([{ name: 'A', files: [{ path: 'agents', folder: true }] }], root), { message });
});

test('loadConfig detects folders relative to the repository root', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cf-load-folder-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'agents'));
  await writeFile(join(root, 'counterfact.yml'), 'version: 1\nagents:\n  - name: A\n    files:\n      - path: agents\n');
  assert.deepEqual(await loadConfig(root), { agents: [{ name: 'A', files: [{ path: 'agents', folder: true }] }] });
});

test('CF_CI_FILE_PICKING=0 restores the five-file refusal and required roles', t => {
  const previous = process.env.CF_CI_FILE_PICKING;
  process.env.CF_CI_FILE_PICKING = '0';
  t.after(() => { if (previous === undefined) delete process.env.CF_CI_FILE_PICKING; else process.env.CF_CI_FILE_PICKING = previous; });
  const files = Array.from({ length: 6 }, (_, i) => ({ path: `${i}.md`, role: 'prompt' }));
  assert.throws(() => parseConfig(text({ version: 1, agents: [{ name: 'A', files }] })), {
    message: 'Agent "A" in counterfact.yml lists 6 files. An agent can list 1 to 5 files.',
  });
  assert.throws(() => parseConfig('version: 1\nagents:\n  - name: A\n    files:\n      - path: agents\n'), /role "undefined"/);
});

test('the off switch preserves legacy file path normalization', () => {
  assert.deepEqual(parseConfig(text({ version: 1, agents: [{ name: 'A', files: [{ path: './folder/', role: 'other' }] }] }), '/unused', { CF_CI_FILE_PICKING: '0' }), {
    agents: [{ name: 'A', files: [{ path: 'folder/', role: 'other' }] }],
  });
});
