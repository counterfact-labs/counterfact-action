import test from 'node:test';import assert from 'node:assert/strict';import { readFile } from 'node:fs/promises';
import { cliArgs,writeProposal,runCli,classify,cliEnvironment,CLI_PACKAGE,CLI_VERSION } from '../src/cli.mjs';import { fakeOptions,fixture } from './helpers/cli.mjs';
for (const fields of [
  { analysisComplete: true, warnings: [] },
  { analysisComplete: false, warnings: ['The structural pass failed; no structural proposals this time.'] },
  { analysisComplete: false },
  { analysisComplete: false, warnings: [], limitReached: true },
  { analysisComplete: null, warnings: [] },
  {},
]) test(`classify preserves the CLI completeness contract: ${JSON.stringify(fields)}`, async () => {
  const output = await fixture('daily-recorded-clean');
  Object.assign(output.stdout, fields);
  const outcome = classify({ ...output, stdout: JSON.stringify(output.stdout) });
  assert.equal(outcome.kind, 'ok');
  for (const key of ['analysisComplete', 'warnings', 'limitReached']) {
    if (key in fields) assert.deepEqual(outcome.result[key], fields[key]);
    else assert.ok(!(key in outcome.result));
  }
});

for (const fields of [
  { analysisComplete: 'false' }, { analysisComplete: 0 }, { analysisComplete: {} },
  { analysisComplete: false, warnings: null }, { analysisComplete: false, warnings: 'failed' },
  { analysisComplete: false, warnings: [5] },
]) test(`malformed completeness fields are unreadable: ${JSON.stringify(fields)}`, async () => {
  const output = await fixture('daily-recorded-clean');
  Object.assign(output.stdout, fields);
  assert.deepEqual(classify({ ...output, stdout: JSON.stringify(output.stdout) }), {
    kind: 'service', cause: 'unreadable', message: "Counterfact's output could not be read.", retryable: false,
    unreadableField: 'warnings' in fields ? 'warnings' : 'analysisComplete',
  });
});

for (const name of ['out-of-runs', 'daily-run-limit', 'legacy-daily-limit', 'run-capacity', 'service-unavailable', 'service-unreachable', 'remote-required', 'input-empty-token']) {
  for (const capacityWaiting of [true, false]) test(`${name}: completeness fields do not change failure classification, capacity waiting: ${capacityWaiting}`, async () => {
    const output = await fixture(name);
    const previous = classify({ ...output, stdout: JSON.stringify(output.stdout) }, { capacityWaiting });
    for (const fields of [{ analysisComplete: false, warnings: [] }, { analysisComplete: null, warnings: ['A pass failed.'] }, { analysisComplete: 'invalid', warnings: null }]) {
      Object.assign(output.stdout, fields);
      assert.deepEqual(classify({ ...output, stdout: JSON.stringify(output.stdout) }, { capacityWaiting }), previous);
    }
  });
}

test('warnings without the completeness field leave older CLI behavior unchanged', async () => {
  const output = await fixture('daily-recorded-clean');
  const previous = classify({ ...output, stdout: JSON.stringify(output.stdout) });
  output.stdout.warnings = { legacy: 'ignored' };
  assert.deepEqual(classify({ ...output, stdout: JSON.stringify(output.stdout) }), previous);
});

for(const [mode,flag] of [[{baseline:'main'},'--baseline'],[{recordBaseline:'main'},'--record-baseline']])test(`args ${flag}`,()=>assert.deepEqual(cliArgs({workspace:'/w',proposalPath:'/p',mode}),['analyze','/w','--proposal','/p','--json',flag,'main']));
test('writes the agent identity and relative paths to the proposal',async()=>{const o=await fakeOptions();const p=await writeProposal({name:'A',files:[{path:'a.md',role:'prompt'}]},0,o.cwd);assert.deepEqual(JSON.parse(await readFile(p,'utf8')),{agentName:'A',files:[{path:'a.md',role:'prompt'}]});});
for(const [name,kind] of [['pr-new-and-fixed','ok'],['pr-no-baseline','ok'],['daily-recorded','ok'],['daily-superseded','ok'],['daily-unchanged','ok'],['out-of-runs','out_of_runs'],['daily-run-limit','out_of_runs'],['legacy-daily-limit','out_of_runs'],['run-capacity','service'],['service-unavailable','service'],['service-unreachable','service'],['garbage','service'],['done-without-ci','service'],['remote-required','input'],['input-empty-token','input']])test(`classifies ${name} as ${kind}`,async()=>assert.equal(classify(await runCli(await fakeOptions([name]))).kind,kind));
test('resolves new and fixed findings',async()=>{const f=await fixture('pr-new-and-fixed');const {result}=classify({...f,stdout:JSON.stringify(f.stdout)});assert.equal(result.comparison,'compared');assert.deepEqual(result.newFindings.map(f=>f.title),['Approval is missing']);assert.deepEqual(result.fixedFindings.map(f=>f.title),['Two rules conflict']);});
test('unchanged keeps baseline commit and time',async()=>{const f=await fixture('daily-unchanged');assert.deepEqual(classify({...f,stdout:JSON.stringify(f.stdout)}).result.baseline,f.stdout.ci.baseline);});
test('out of runs validates URL and reset time',async()=>{const f=await fixture('out-of-runs');for(const url of ['http://bad','javascript:alert(1)','not a URL']){f.stdout.error.planUrl=url;f.stdout.error.resetsAt='bad';const o=classify({...f,stdout:JSON.stringify(f.stdout)});assert.equal(o.planUrl,null);assert.equal(o.resetsAt,null);}});
test('done without ci or unknown comparison is not retryable',async()=>{const f=await fixture('done-without-ci');for(const ci of [null,{comparison:'unknown'}]){f.stdout.ci=ci;assert.equal(classify({...f,stdout:JSON.stringify(f.stdout)}).retryable,false);}});
test('malformed finding arrays in a saved result are not retried',async()=>{const f=await fixture('pr-new-and-fixed');f.stdout.findings='wrong';assert.deepEqual(classify({...f,stdout:JSON.stringify(f.stdout)}),{kind:'service',cause:'unreadable',message:"Counterfact's output could not be read.",retryable:false,unreadableField:'findings'});});
for (const fields of [{}, { severity: null }, { severity: 'critical', headline: 'Short title', ifLeft: 'Customers lose time.' }, { severity: 'unknown', headline: '', ifLeft: '' }]) test(`optional finding presentation fields parse: ${JSON.stringify(fields)}`, async () => {
  const output = await fixture('pr-new-and-fixed');
  for (const finding of [...output.stdout.findings, ...output.stdout.fixedFindings]) {
    delete finding.severity;
    Object.assign(finding, fields);
  }
  const result = classify({ ...output, stdout: JSON.stringify(output.stdout) });
  assert.equal(result.kind, 'ok');
  assert.deepEqual(result.result.newFindings, output.stdout.findings);
  assert.deepEqual(result.result.fixedFindings, output.stdout.fixedFindings);
});
for (const list of ['findings', 'fixedFindings']) for (const fields of [{ severity: 5 }, { severity: {} }, { headline: null }, { headline: 5 }, { ifLeft: null }, { ifLeft: false }]) test(`invalid presentation fields in ${list} are rejected: ${JSON.stringify(fields)}`, async () => {
  const output = await fixture('pr-new-and-fixed');
  Object.assign(output.stdout[list][0], fields);
  assert.deepEqual(classify({ ...output, stdout: JSON.stringify(output.stdout) }), {
    kind: 'service', cause: 'unreadable', message: "Counterfact's output could not be read.", retryable: false, unreadableField: list,
  });
});
test('timeout is a service failure that cannot be retried',async()=>{const o=await fakeOptions();o.env.CF_FAKE_CLI_HANG='1';assert.equal(classify(await runCli({...o,timeoutMs:100,killGraceMs:100})).kind,'service');});
test('runs from temp with token and CI; captures stdout',async()=>{const o=await fakeOptions();const raw=await runCli(o);assert.match(raw.stdout,/schemaVersion/);assert.doesNotMatch(raw.stdout,/cf_test/);const logged=JSON.parse((await readFile(o.env.CF_FAKE_CLI_ARGV_LOG,'utf8')).trim());delete logged.envKeys;assert.deepEqual(logged,{args:[],cwd:o.cwd,ci:'true',hasToken:true});});
test('spawn failures are classified as service errors',async()=>assert.equal(classify(await runCli({command:['/does-not-exist'],args:[],env:{},cwd:'/tmp'})).kind,'service'));
test('timeout terminates a launcher and its analysis child',async()=>{
 const {writeFile}=await import('node:fs/promises');const {join}=await import('node:path');const {setTimeout:delay}=await import('node:timers/promises');
 const o=await fakeOptions();const pidFile=join(o.cwd,'child.pid');const script=join(o.cwd,'launcher.mjs');
 await writeFile(script,`import {spawn} from 'node:child_process';import {writeFileSync} from 'node:fs';const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'inherit'});writeFileSync(${JSON.stringify(pidFile)},String(child.pid));setInterval(()=>{},1000);`);
 const pending=runCli({command:[process.execPath,script],args:[],env:{},cwd:o.cwd,timeoutMs:200,killGraceMs:100});
 const result=await Promise.race([pending,delay(1200,'still-running')]);
 if(result==='still-running'){const pid=Number(await readFile(pidFile,'utf8'));try{process.kill(pid,'SIGKILL');}catch{/* Already gone. */}await pending;}
 assert.notEqual(result,'still-running','the analysis child must not outlive the CLI timeout');
});
test('timeout escalation survives launcher exit when its child ignores SIGTERM',async()=>{
 const {writeFile}=await import('node:fs/promises');const {join}=await import('node:path');const {setTimeout:delay}=await import('node:timers/promises');
 const o=await fakeOptions();const heartbeat=join(o.cwd,'heartbeat');const pidFile=join(o.cwd,'pid');const worker=join(o.cwd,'worker.mjs');const launcher=join(o.cwd,'launcher.mjs');
 await writeFile(worker,`import {appendFileSync} from 'node:fs';process.on('SIGTERM',()=>{});setInterval(()=>appendFileSync(${JSON.stringify(heartbeat)},'x'),20);`);
 await writeFile(launcher,`import {spawn} from 'node:child_process';import {writeFileSync} from 'node:fs';const child=spawn(process.execPath,[${JSON.stringify(worker)}],{stdio:'ignore'});writeFileSync(${JSON.stringify(pidFile)},String(child.pid));setInterval(()=>{},1000);`);
 const result=await runCli({command:[process.execPath,launcher],args:[],env:{},cwd:o.cwd,timeoutMs:200,killGraceMs:100});assert.equal(result.timedOut,true);
 const before=await readFile(heartbeat,'utf8');await delay(100);const after=await readFile(heartbeat,'utf8');
 try{process.kill(Number(await readFile(pidFile,'utf8')),'SIGKILL');}catch{/* Already terminated. */}
 assert.equal(after,before,'SIGKILL must stop the child before timeout cleanup completes');
});

test('the CLI child environment is built explicitly and holds no GitHub or other secret tokens', () => {
  const env = {
    PATH: '/usr/bin', HOME: '/home/runner', RUNNER_TEMP: '/tmp/runner', HTTPS_PROXY: 'http://proxy.example.test',
    CF_RELAY_URL: 'https://relay.example.test', COUNTERFACT_URL: 'https://console.example.test',
    CF_ACTION_TOKEN: 'cfc1.secret', CF_ACTION_GITHUB_TOKEN: 'ghs_action', CF_ACTION_TARGET: '{}', CF_ACTION_FAIL_ON_NEW: 'true', CF_ACTION_RUNOUT_ONCE: 'false',
    GITHUB_TOKEN: 'ghs_env', GH_TOKEN: 'ghs_gh', GITHUB_PAT: 'ghp_pat', ACTIONS_RUNTIME_TOKEN: 'runtime', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'oidc',
    NODE_AUTH_TOKEN: 'npm', NPM_TOKEN: 'npm', INPUT_TOKEN: 'cfc1.secret', ANTHROPIC_API_KEY: 'sk', CF_SOME_SECRET: 'x', COUNTERFACT_TOKEN: 'stale',
    GITHUB_REPOSITORY: 'team/repo', SSH_AUTH_SOCK: '/tmp/agent',
  };
  assert.deepEqual(cliEnvironment(env), {
    PATH: '/usr/bin', HOME: '/home/runner', RUNNER_TEMP: '/tmp/runner', HTTPS_PROXY: 'http://proxy.example.test',
    CF_RELAY_URL: 'https://relay.example.test', COUNTERFACT_URL: 'https://console.example.test', COUNTERFACT_TOKEN: 'cfc1.secret',
  });
});

test('the completeness off switch reaches the CLI child and its legacy result stays clean', async () => {
  const o = await fakeOptions(['pr-no-new']);
  const raw = await runCli({ ...o, env: cliEnvironment({ ...o.env, CF_ANALYSIS_COMPLETENESS: '0' }) });
  const logged = JSON.parse((await readFile(o.env.CF_FAKE_CLI_ARGV_LOG, 'utf8')).trim());
  assert.ok(logged.envKeys.includes('CF_ANALYSIS_COMPLETENESS'));
  assert.equal(cliEnvironment({ CF_ANALYSIS_COMPLETENESS: '0' }).CF_ANALYSIS_COMPLETENESS, '0');
  const outcome = classify(raw);
  assert.equal(outcome.kind, 'ok');
  assert.ok(!('analysisComplete' in outcome.result));
});

test('runCli passes only the given environment, not the Action process environment', async () => {
  const o = await fakeOptions();
  process.env.CF_ACTION_GITHUB_TOKEN_PROBE = 'ghs_probe';
  try { await runCli(o); } finally { delete process.env.CF_ACTION_GITHUB_TOKEN_PROBE; }
  const logged = JSON.parse((await readFile(o.env.CF_FAKE_CLI_ARGV_LOG, 'utf8')).trim());
  assert.deepEqual(logged.envKeys, [...Object.keys(o.env), 'CI'].sort());
});

test('the Action pins one exact CLI version', () => {
  assert.equal(CLI_VERSION, '0.4.18');
  assert.equal(CLI_PACKAGE, '@counterfact-labs/cli@0.4.18');
});

test('writeProposal expands folders using the repository root and preserves explicit roles', async () => {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const o = await fakeOptions();
  const root = join(o.cwd, 'repository');
  await mkdir(join(root, 'agents'), { recursive: true });
  await writeFile(join(root, 'agents/prompt.md'), 'prompt');
  await writeFile(join(root, 'agents/tool.py'), 'tool');
  const file = await writeProposal({ name: 'A', files: [{ path: 'agents', folder: true }, { path: 'agents/prompt.md', role: 'prompt' }] }, 0, o.cwd, root);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { agentName: 'A', files: [
    { path: 'agents/tool.py', role: 'other', source: 'folder' }, { path: 'agents/prompt.md', role: 'prompt' },
  ] });
});

for (const lists of [
  { analyzedFiles: ['prompt.md', 'tools.py', 'config.json'], omittedFiles: [{ path: 'big.md', reason: 'too-large' }, { path: 'key.env', reason: 'secret' }] },
  { analyzedFiles: [] }, { omittedFiles: [] },
]) test(`classify preserves optional file lists: ${JSON.stringify(lists)}`, async () => {
  const f = await fixture('daily-recorded-clean');
  Object.assign(f.stdout, lists);
  const outcome = classify({ ...f, stdout: JSON.stringify(f.stdout) });
  assert.equal(outcome.kind, 'ok');
  for (const [key, value] of Object.entries(lists)) assert.deepEqual(outcome.result[key], value);
  for (const key of ['analyzedFiles', 'omittedFiles']) if (!(key in lists)) assert.ok(!(key in outcome.result));
});

test('an older CLI result keeps both file list fields absent', async () => {
  const f = await fixture('daily-recorded-clean');
  const outcome = classify({ ...f, stdout: JSON.stringify(f.stdout) });
  assert.ok(!('analyzedFiles' in outcome.result));
  assert.ok(!('omittedFiles' in outcome.result));
});

for (const fields of [
  { analyzedFiles: null }, { analyzedFiles: 'a.md' }, { analyzedFiles: [5] },
  { omittedFiles: null }, { omittedFiles: {} }, { omittedFiles: [null] },
  { omittedFiles: [{ path: 5, reason: 'secret' }] }, { omittedFiles: [{ path: 'a.md' }] },
]) test(`malformed optional file lists are not retried: ${JSON.stringify(fields)}`, async () => {
  const f = await fixture('daily-recorded-clean');
  Object.assign(f.stdout, fields);
  assert.deepEqual(classify({ ...f, stdout: JSON.stringify(f.stdout) }), {
    kind: 'service', cause: 'unreadable', message: "Counterfact's output could not be read.", retryable: false, unreadableField: Object.keys(fields)[0],
  });
});

test('a finished result the Action cannot read names the part that failed', async () => {
  const f = await fixture('pr-new-and-fixed');
  const cases = [
    ['ci', s => { s.ci = null; }],
    ['ci.comparison', s => { s.ci = { ...s.ci, comparison: 'unknown' }; }],
    ['findings', s => { s.findings = [{ id: 1 }]; }],
    ['analyzedFiles', s => { s.analyzedFiles = [1]; }],
    ['omittedFiles', s => { s.omittedFiles = [{ path: 'a.md' }]; }],
    ['newFindingIds', s => { delete s.newFindingIds; }],
    ['fixedFindings', s => { s.fixedFindings = [{ id: 'x', title: 'y', file: 3 }]; }],
  ];
  for (const [field, change] of cases) {
    const stdout = structuredClone(f.stdout); change(stdout);
    const outcome = classify({ ...f, stdout: JSON.stringify(stdout) });
    assert.equal(outcome.kind, 'service', field);
    assert.equal(outcome.retryable, false, field);
    assert.equal(outcome.unreadableField, field);
  }
});

test('human lines around the JSON result do not hide it', async () => {
  for (const name of ['pr-new-and-fixed', 'out-of-runs', 'daily-unchanged']) {
    const o = await fakeOptions([name]); o.env.CF_FAKE_CLI_NOISE = '1';
    const raw = await runCli(o);
    assert.match(raw.stdout.trimEnd().split('\n').at(-1), /^\[1, 2\]$/);
    const expected = classify({ ...raw, stdout: raw.stdout.split('\n').find(line => line.includes('"schemaVersion":1')) });
    assert.deepEqual(classify(raw), expected);
    assert.notEqual(expected.kind, 'service');
  }
});
test('output with no JSON result of this schema is not retried', () => {
  for (const stdout of ['Full results: https://example.test\n', '{"schemaVersion":2,"status":"done"}\nFull results: x\n', '[1]\nnull\n"text"\n'])
    assert.deepEqual(classify({ exitCode: 0, stdout }), { kind: 'service', cause: 'unreadable', message: "Counterfact's output could not be read.", retryable: false, diagnostics: stdout.trim() });
});

for (const [code, message, seconds] of [
  ['rate_limited', 'Too many requests. Try again in about 42 seconds.', 42],
  ['rate_limited', 'Too many requests. Try again in about 2 minutes.', 120],
  ['rate_limited', 'Too many requests. Try again in about 1 hour.', 3600],
  ['run_capacity_used', "Counterfact can't start new analyses today. Try again tomorrow; this didn't use a run.", undefined],
  ['unavailable', 'The analysis service is unavailable.', undefined],
  ['console_unavailable', 'The console is unavailable.', undefined],
]) test(`pinned CLI service refusal ${code} keeps code and exposed wait`, () => {
  const result = classify({ exitCode: 3, stdout: JSON.stringify({ schemaVersion: 1, status: 'failed', error: { class: 'service_error', code, message } }) });
  assert.equal(result.code, code); assert.equal(result.retryAfterSeconds, seconds); assert.equal(result.retryable, true);
});
test('service timing fields are accepted when supplied by a future CLI', () => {
  const result = classify({ exitCode: 3, stdout: JSON.stringify({ schemaVersion: 1, error: { class: 'service_error', code: 'run_capacity_used', message: 'capacity', retryAfterSeconds: 90, resetsAt: '2026-12-26T22:00:00Z' } }) });
  assert.equal(result.resetsAt, '2026-12-26T22:00:00Z'); assert.equal(result.retryAfterSeconds, 90);
});
for (const [code, kind] of [['free_cap_reached', 'service'], ['org_spend_limit', 'input']]) test(`legacy exit-1 refusal ${code} is ${kind}`, () => {
  const result = classify({ exitCode: 1, stdout: JSON.stringify({ schemaVersion: 1, error: { class: 'input_error', code, message: code } }) });
  assert.equal(result.kind, kind);
});
test('runCli captures stderr timing without needing structured output', async () => {
  const raw = await runCli({ command: [process.execPath, '-e', 'process.stderr.write("Too many requests. Try again in about 37 seconds.\\n"); process.exitCode=3;'], args: [], env: {}, cwd: '/tmp' });
  assert.match(raw.stderr, /37 seconds/); assert.equal(classify(raw).retryable, false);
});

for (const raw of [
  { exitCode: null, stdout: '', timedOut: true },
  { exitCode: null, stdout: '', spawnError: 'ENOENT' },
  { exitCode: 0, stdout: 'unreadable result' },
  { exitCode: 3, stdout: 'unreadable service error' },
]) test(`ambiguous failure cannot launch another analysis: ${JSON.stringify(raw)}`, () => {
  assert.equal(classify(raw).retryable, false);
});

test('a failed result with an analysis id cannot launch another analysis', () => {
  const result = classify({ exitCode: 3, stdout: JSON.stringify({ schemaVersion: 1, status: 'failed', checkId: 'already-spent-a-run', error: { class: 'service_error', code: 'unavailable', message: 'lost analysis' } }) });
  assert.equal(result.retryable, false);
});

for (const fields of [{ timedOut: true }, { spawnError: 'ENOENT' }, {}]) test(`early CLI failures preserve their diagnostics: ${JSON.stringify(fields)}`, () => {
  const outcome = classify({ exitCode: 1, stdout: 'npx download failed', stderr: 'npm ERR! E404 package unavailable', ...fields });
  assert.ok(outcome.diagnostics.includes('npm ERR! E404 package unavailable'));
  if (!Object.keys(fields).length) assert.ok(outcome.diagnostics.includes('npx download failed'));
});

for (const [raw, cause] of [
  [{ exitCode: null, stdout: '', timedOut: true }, 'timeout'],
  [{ exitCode: null, stdout: '', spawnError: 'ENOENT' }, 'spawn'],
  [{ exitCode: 1, stdout: 'bad output' }, 'unreadable'],
  [{ exitCode: 3, stdout: JSON.stringify({ schemaVersion: 1, status: 'failed', error: { class: 'service_error', message: 'offline' } }) }, 'service'],
  [{ exitCode: 1, stdout: JSON.stringify({ schemaVersion: 1, status: 'failed', error: { class: 'input_error', message: 'bad config' } }) }, 'input'],
]) test(`CLI classification records the ${cause} cause`, () => {
  assert.equal(classify(raw).cause, cause);
});

test('published CLI diagnostics omit realistic progress and duplicated message lines and have a bound', () => {
  const message = "Counterfact couldn't find an agent prompt in this folder. Add the prompt to counterfact.yml and try again.";
  const outcome = classify({ exitCode: 1, stdout: JSON.stringify({ schemaVersion: 1, error: { class: 'input_error', message } }), stderr: `Elapsed: 2m. Estimated finish: 3m.\r${message}\nAGENTS.md: the file is classified as repository guidance [coding-guide]\n${'diagnostic '.repeat(7000)}` });
  assert.doesNotMatch(outcome.diagnostics, /Elapsed|Estimated finish|couldn't find/);
  assert.ok(outcome.diagnostics.startsWith('AGENTS.md:'));
  assert.ok(outcome.diagnostics.length <= 2000);
});

for (const stage of ['Preparing the analysis.', 'Analyzing the agent.', 'Saving the results.']) test(`diagnostics drop the pinned CLI progress line: ${stage}`, async () => {
  const { failureDiagnostics } = await import('../src/cli.mjs');
  assert.equal(failureDiagnostics(`${stage} Elapsed: 4 seconds. Estimated finish: 12/27/2026, 12:03:00 PM PST.\nAGENTS.md: repository guidance`), 'AGENTS.md: repository guidance');
});
