import test from 'node:test';import assert from 'node:assert/strict';import { writeFile,readFile,mkdir,symlink } from 'node:fs/promises';import { spawn } from 'node:child_process';import { join } from 'node:path';
import { run } from '../src/run.mjs';import { createFakeGitHub } from './helpers/fake-github.mjs';import { fakeOptions,fixture } from './helpers/cli.mjs';import { renderIssue,parseSections } from '../src/issue.mjs';import { daily } from './helpers/outcomes.mjs';import { GitHubError } from '../src/github.mjs';
import { waitingComment } from './helpers/capacity.mjs';
const discussionsHelp = 'Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions';
async function setup({fixtures=['pr-new-and-fixed'],agents=1,mode='pull_request',github={},config,token='cf_secret_action',failOnNew='false'}={}){
 const o=await fakeOptions(fixtures);const workspace=join(o.cwd,'workspace');await mkdir(join(workspace,'skills/counterfact'),{recursive:true});await writeFile(join(workspace,'skills/counterfact/SKILL.md'),'prompt');await writeFile(join(workspace,'b.md'),'second prompt');
 await writeFile(join(workspace,'counterfact.yml'),config??JSON.stringify({version:1,agents:[{name:'A',files:[{path:'skills/counterfact/SKILL.md',role:'prompt'}]},...(agents>1?[{name:'B',files:[{path:'b.md',role:'prompt'}]}]:[])]}));
 const eventPath=join(o.cwd,'event.json');await writeFile(eventPath,JSON.stringify({repository:{default_branch:'main'}}));const annotations=[],logs=[];let time=Date.parse('2026-12-18T20:00:00Z');const sleeps=[];const calls=[];
 const deps={env:{...o.env,CF_ACTION_TOKEN:token,CF_ACTION_FAIL_ON_NEW:failOnNew,GITHUB_WORKSPACE:workspace,GITHUB_EVENT_PATH:eventPath},target:mode==='daily'?{mode,branch:'main',sha:'abc123456789'}:{mode,number:7,headSha:'abc123456789',skip:null},github:createFakeGitHub(github),cli:{command:o.command,spawn:(...args)=>{calls.push(args);return spawn(...args);}},tempDir:o.cwd,random:()=>0.5,now:()=>time,sleep:async n=>{time+=n;sleeps.push(n);},annotate:(kind,message)=>kind==='log'?logs.push(message):annotations.push({kind,message})};
 return {deps,annotations,logs,calls,sleeps,gh:deps.github,workspace};
}
function setClock(s, iso) {
 let time = Date.parse(iso);
 s.deps.now = () => time;
 s.deps.sleep = async n => { time += n; s.sleeps.push(n); };
}
const oldIssue=async()=>({number:3,title:'Counterfact: agent check',userType:'Bot',body:renderIssue({previousBody:null,branch:'main',date:'December 17, 2026',agents:[await daily('A'),await daily('B')]})});

const monthlyMessage = 'This account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific.';
async function setRefusal(s, overrides = {}) {
  const output = await fixture('out-of-runs');
  Object.assign(output.stdout.error, { message: monthlyMessage, planUrl: null }, overrides);
  const path = join(s.deps.tempDir, 'refusal.json');
  await writeFile(path, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = path;
}
const issueWrites = gh => gh.calls.filter(c => ['createIssue', 'updateIssue'].includes(c.method));
const commentWrites = gh => gh.calls.filter(c => ['createIssueComment', 'updateIssueComment'].includes(c.method));

async function setAnalysisResult(s, fields, fixtureName = s.deps.target.mode === 'daily' ? 'daily-recorded-clean' : 'pr-no-new') {
  const output = await fixture(fixtureName);
  Object.assign(output.stdout, fields);
  const file = join(s.deps.tempDir, 'analysis-result.json');
  await writeFile(file, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  return output;
}

for (const mode of ['daily', 'pull_request']) for (const scenario of [
  { label: 'complete', fields: { analysisComplete: true, warnings: [] }, exit: 0 },
  { label: 'incomplete with a reason', fields: { analysisComplete: false, warnings: ['The structural pass failed; no structural proposals this time.'] }, exit: 1 },
  { label: 'incomplete without a reason', fields: { analysisComplete: false }, exit: 1 },
  { label: 'unknown completeness', fields: { analysisComplete: null, warnings: [] }, exit: 1 },
  { label: 'older CLI with no field', fields: {}, exit: 0 },
]) test(`${mode}: ${scenario.label} controls visible results, issue closure, and job conclusion`, async () => {
  const s = await setup({ mode, github: mode === 'daily' ? { issues: [{ ...await oldIssue(), state: 'open' }] } : {} });
  await setAnalysisResult(s, scenario.fields);
  assert.equal(await run(s.deps), scenario.exit);
  assert.equal(s.calls.length, 1, 'an incomplete analysis must not be retried');
  const body = mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body;
  for (const text of [body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    if (scenario.exit) {
      assert.match(text, /Analysis incomplete\./);
      assert.doesNotMatch(text, /No (?:new )?(?:problems|findings)/i);
      if (scenario.fields.warnings?.length) assert.ok(text.includes(scenario.fields.warnings[0]));
    } else {
      assert.match(text, mode === 'daily' ? /No problems found/ : /No new problems found/);
      assert.doesNotMatch(text, /incomplete/i);
    }
  }
  if (mode === 'daily') assert.equal(s.gh.issues[0].state, scenario.exit ? 'open' : 'closed');
  if (scenario.exit) assert.ok(s.annotations.some(a => a.kind === 'error' && /Analysis incomplete\./.test(a.message)));
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: failure-posting switches cannot hide an incomplete analysis`, async () => {
  const s = await setup({ mode });
  Object.assign(s.deps.env, { CF_ACTION_FAILURE_POSTS: 'false', CF_ACTION_RUNOUT_ONCE: 'false', CF_ACTION_CAPACITY_WAIT: 'false' });
  await setAnalysisResult(s, { analysisComplete: false, warnings: [] });
  assert.equal(await run(s.deps), 1);
  assert.match(mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body, /Analysis incomplete\./);
});

for (const mode of ['daily', 'pull_request']) for (const fixtureName of ['service-unavailable', 'service-unreachable', 'run-capacity', 'out-of-runs', 'daily-run-limit', 'legacy-daily-limit', 'remote-required', 'input-empty-token', 'done-without-ci']) test(`${mode}: completeness fields preserve ${fixtureName} text, issue policy, and exit code on repeated checks`, async () => {
  const scenarios = [];
  for (const fields of [{}, { analysisComplete: false, warnings: ['A required analysis check failed.'] }]) {
    const s = await setup({ mode });
    const output = await fixture(fixtureName);
    if (fixtureName === 'run-capacity') output.stdout.error.retryAfterSeconds = 86400;
    await setAnalysisResult(s, { ...fields, error: output.stdout.error }, fixtureName);
    const exits = [await run(s.deps), await run(s.deps)];
    scenarios.push({ exits, issues: s.gh.issues, comments: s.gh.comments, annotations: s.annotations,
      issueWrites: issueWrites(s.gh), commentWrites: commentWrites(s.gh), summary: await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8') });
  }
  assert.deepEqual(scenarios[1], scenarios[0]);
  assert.doesNotMatch(scenarios[1].summary, /Analysis incomplete|A required analysis check failed/);
});

for (const fixtureName of ['out-of-runs', 'daily-run-limit', 'run-capacity']) test(`completeness fields cannot reopen a closed-clean issue for ${fixtureName}`, async () => {
  const previous = { ...await oldIssue(), state: 'closed', body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) + '\n<!-- counterfact-action:closed-clean -->' };
  const scenarios = [];
  for (const fields of [{}, { analysisComplete: false, warnings: [] }]) {
    const s = await setup({ mode: 'daily', github: { issues: [{ ...previous }] } });
    const output = await fixture(fixtureName);
    if (fixtureName === 'run-capacity') output.stdout.error.retryAfterSeconds = 86400;
    await setAnalysisResult(s, { ...fields, error: output.stdout.error }, fixtureName);
    scenarios.push({ exit: await run(s.deps), issues: s.gh.issues, writes: issueWrites(s.gh) });
  }
  assert.deepEqual(scenarios[1], scenarios[0]);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: the spending-limit reason reaches reports and the job error`, async () => {
  const s = await setup({ mode });
  await setAnalysisResult(s, { analysisComplete: false, warnings: [], limitReached: true });
  assert.equal(await run(s.deps), 1);
  for (const text of [mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body,
    await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), s.annotations.find(a => a.kind === 'error').message]) {
    assert.match(text, /Analysis incomplete\./);
    assert.match(text, /Some checks were skipped to keep this analysis within its spending limit\./);
  }
});

test('an incomplete daily analysis opens a notice instead of staying quietly clean', async () => {
  const s = await setup({ mode: 'daily' });
  await setAnalysisResult(s, { analysisComplete: false });
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.match(s.gh.issues[0].body, /Analysis incomplete\./);
});

test('an incomplete analysis reopens an issue previously closed clean', async () => {
  const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] });
  const s = await setup({ mode: 'daily', github: { issues: [{ number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed', body: body + '\n<!-- counterfact-action:closed-clean -->' }] } });
  await setAnalysisResult(s, { analysisComplete: false });
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.doesNotMatch(s.gh.issues[0].body, /closed-clean|No problems found/);
});

test('unchanged daily recovery preserves an incomplete result and its reason', async () => {
  const first = await setup({ mode: 'daily' });
  const recorded = await setAnalysisResult(first, { analysisComplete: false, warnings: ['The structural pass failed; no structural proposals this time.'] });
  assert.equal(await run(first.deps), 1);
  const second = await setup({ mode: 'daily', fixtures: ['daily-unchanged'] });
  second.deps.tempDir = first.deps.tempDir;
  await setAnalysisResult(second, { analysisComplete: true, warnings: [], ci: { comparison: 'unchanged', baseline: { checkId: recorded.stdout.checkId, commit: first.deps.target.sha } } }, 'daily-unchanged');
  assert.equal(await run(second.deps), 1);
  for (const text of [second.gh.issues[0].body, await readFile(second.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.match(text, /Analysis incomplete\./);
    assert.match(text, /The structural pass failed; no structural proposals this time\./);
    assert.doesNotMatch(text, /No problems found/);
  }
});

for (const cached of [true, false]) test(`the completeness off switch restores clean unchanged behavior after an incomplete result, cache available: ${cached}`, async () => {
  const s = await setup({ mode: 'daily' });
  const recorded = await setAnalysisResult(s, { analysisComplete: false, warnings: ['A pass failed.'], limitReached: true });
  assert.equal(await run(s.deps), 1);
  s.deps.env.CF_ANALYSIS_COMPLETENESS = '0';
  if (!cached) s.deps.env.CF_ACTION_RESULTS_CACHE = 'false';
  await setAnalysisResult(s, { ci: { comparison: 'unchanged', baseline: { checkId: recorded.stdout.checkId, commit: s.deps.target.sha } } }, 'daily-unchanged');
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'off-summary.md');
  s.annotations.length = 0;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].state, 'closed');
  assert.ok(!s.annotations.some(a => a.kind === 'error'));
  assert.doesNotMatch(await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), /Analysis incomplete|spending limit|A pass failed/);
});

for (const comparison of ['superseded', 'recorded']) test(`a complete ${comparison} result cannot close a retained incomplete section`, async () => {
  const s = await setup({ mode: 'daily' });
  await setAnalysisResult(s, { analysisComplete: false, warnings: ['The current analysis failed.'] });
  assert.equal(await run(s.deps), 1);
  const section = parseSections(s.gh.issues[0].body).get('A');
  setClock(s, comparison === 'recorded' ? '2026-12-17T20:00:00Z' : '2026-12-19T20:00:00Z');
  await setAnalysisResult(s, { analysisComplete: true, warnings: [] }, comparison === 'recorded' ? 'daily-recorded-clean' : 'daily-superseded');
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'retained-summary.md');
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.equal(parseSections(s.gh.issues[0].body).get('A'), section);
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /Analysis incomplete\./);
  assert.match(summary, /The current analysis failed\./);
  assert.doesNotMatch(summary, /No problems found|closed-clean/);
});

test('an incomplete superseded daily result shows its reason in the summary and keeps the live section', async () => {
  const previous = { ...await oldIssue(), state: 'open' };
  const s = await setup({ mode: 'daily', github: { issues: [previous] } });
  await setAnalysisResult(s, { analysisComplete: false, warnings: ['An older analysis pass failed.'] }, 'daily-superseded');
  assert.equal(await run(s.deps), 1);
  assert.equal(parseSections(s.gh.issues[0].body).get('A'), parseSections(previous.body).get('A'));
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /Analysis incomplete\./);
  assert.match(summary, /An older analysis pass failed\./);
  assert.doesNotMatch(summary, /No problems found/);
});

for (const newerSection of [false, true]) test(`retaining one incomplete daily section keeps another agent's current incomplete superseded reason in the summary, newer section: ${newerSection}`, async () => {
  const s = await setup({ mode: 'daily', agents: 2 });
  s.deps.env.CF_ACTION_RESULTS_CACHE = 'false';
  await setAnalysisResult(s, { analysisComplete: false, warnings: ['A reading pass failed.'] });
  s.deps.env.CF_FAKE_CLI_FIXTURES += ',' + (await fakeOptions(['daily-recorded-clean'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 1);
  if (newerSection) s.gh.issues[0].body = s.gh.issues[0].body.replace('<!-- counterfact-agent:Qg -->\n<!-- counterfact-started:2026-12-18T20:00:00.000Z -->', '<!-- counterfact-agent:Qg -->\n<!-- counterfact-started:2026-12-19T20:00:00.000Z -->');
  const priorB = parseSections(s.gh.issues[0].body).get('B');
  await setAnalysisResult(s, { analysisComplete: true, warnings: [] }, 'daily-unchanged');
  const superseded = await fixture('daily-superseded');
  Object.assign(superseded.stdout, { analysisComplete: false, warnings: ['B structural pass failed.'] });
  const file = join(s.deps.tempDir, 'b-superseded.json');
  await writeFile(file, JSON.stringify(superseded));
  s.deps.env.CF_FAKE_CLI_FIXTURES += ',' + file;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'mixed-summary.md');
  assert.equal(await run(s.deps), 1);
  assert.equal(parseSections(s.gh.issues[0].body).get('B'), priorB);
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /### A[\s\S]*A reading pass failed\.[\s\S]*### B[\s\S]*B structural pass failed\./);
  assert.doesNotMatch(summary, /No problems found/);
});

for (const recovery of ['disabled', 'evicted', 'load failed', 'save failed']) test(`an unchanged daily result retains its incomplete status when recovery is ${recovery}`, async () => {
  const s = await setup({ mode: 'daily' });
  if (recovery === 'disabled') s.deps.env.CF_ACTION_RESULTS_CACHE = 'false';
  else s.deps.resultStore = {
    save: async () => { if (recovery === 'save failed') throw Error('cache unavailable'); },
    load: async () => { if (recovery === 'load failed') throw Error('cache unavailable'); return null; },
  };
  const recorded = await setAnalysisResult(s, { analysisComplete: false, warnings: ['The structural pass failed; no structural proposals this time.'] });
  assert.equal(await run(s.deps), 1);
  const section = parseSections(s.gh.issues[0].body).get('A');
  setClock(s, '2026-12-19T20:00:00Z');
  await setAnalysisResult(s, { analysisComplete: true, warnings: [], ci: { comparison: 'unchanged', baseline: { checkId: recorded.stdout.checkId, commit: s.deps.target.sha } } }, 'daily-unchanged');
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'unchanged-summary.md');
  s.annotations.length = 0;
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.equal(parseSections(s.gh.issues[0].body).get('A'), section);
  for (const text of [s.gh.issues[0].body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.match(text, /Analysis incomplete\./);
    assert.match(text, /The structural pass failed; no structural proposals this time\./);
    assert.doesNotMatch(text, /No problems found|closed-clean/);
  }
  assert.ok(s.annotations.some(a => a.kind === 'error' && /A: Analysis incomplete\./.test(a.message)));
});

for (const status of [403, 503]) test(`an unchanged incomplete agent still fails the job when another agent's issue update returns ${status}`, async () => {
  const s = await setup({ mode: 'daily', agents: 2 });
  s.deps.env.CF_ACTION_RESULTS_CACHE = 'false';
  await setAnalysisResult(s, { analysisComplete: false, warnings: ['A reading pass failed.'] });
  s.deps.env.CF_FAKE_CLI_FIXTURES += ',' + (await fakeOptions(['daily-recorded-clean'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 1);
  const previousBody = s.gh.issues[0].body;
  setClock(s, '2026-12-19T20:00:00Z');
  await setAnalysisResult(s, { analysisComplete: true, warnings: [] }, 'daily-unchanged');
  s.deps.env.CF_FAKE_CLI_FIXTURES += ',' + (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'failed-update-summary.md');
  s.annotations.length = 0;
  let attempts = 0;
  s.gh.updateIssue = async () => { attempts++; throw new GitHubError(status, 'GitHub could not update the issue.'); };
  const exit = await run(s.deps);
  assert.equal(exit, 1);
  assert.ok(s.annotations.some(a => a.kind === 'error' && a.message === `A: Analysis incomplete. ${discussionsHelp}`));
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /### A[\s\S]*Analysis incomplete\.[\s\S]*A reading pass failed\.[\s\S]*### B[\s\S]*Approval is missing/);
  assert.doesNotMatch(summary, /No problems found/);
  assert.equal(s.gh.issues[0].body, previousBody);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.equal(attempts, status === 403 ? 1 : 3);
  assert.equal(s.calls.length, 4, 'publication retries must not rerun either analysis');
});

test('a blocked agent retains its earlier incomplete PR result beside another agent\'s current result', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  await setAnalysisResult(s, { analysisComplete: false });
  assert.equal(await run(s.deps), 1);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['done-without-ci', 'pr-new-and-fixed'])).env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /### A[\s\S]*last check that ran[\s\S]*Analysis incomplete\.[\s\S]*### B[\s\S]*Approval is missing/);
});


for (const picking of [undefined, '0']) test(`configuration-only PR with unavailable base checks configured agents, file picking ${picking ?? 'default'}`, async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['counterfact.yml'] } });
  if (picking) s.deps.env.CF_CI_FILE_PICKING = picking;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.match(s.gh.comments[0].body, /### A[\s\S]*### B/);
  assert.doesNotMatch(s.gh.comments[0].body, /does not change/);
});

test('configuration-only PR validates a newly configured missing path before sign-in', async () => {
  const config = JSON.stringify({ version: 1, agents: [{ name: 'New agent', files: [{ path: 'missing-agent.md', role: 'prompt' }] }] });
  const s = await setup({ config, github: { pullFiles: ['counterfact.yml'] } });
  s.deps.fetch = async () => { assert.fail('invalid paths must fail before sign-in'); };
  assert.equal(await run(s.deps), 1);
  assert.equal(s.calls.length, 0);
  assert.match(s.gh.comments[0].body, /Agent "New agent" lists missing-agent\.md, but that file does not exist/);
});

test('a changed default-branch agent entry makes its recorded comparison stale', async () => {
  const s = await setup({ github: { compare: { files: ['counterfact.yml'], complete: true } } });
  s.gh.getFileContent = async (_path, ref) => JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: ref === 'head-main' ? 'prompt' : 'other' }] }] });
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /changed after that commit/);
});

for (const picking of [undefined, '0']) test(`adding C checks only C, file picking ${picking ?? 'default'}`, async () => {
  const entries = ['A', 'B', 'C'].map(name => ({ name, files: [{ path: name === 'A' ? 'skills/counterfact/SKILL.md' : 'b.md', role: 'prompt' }] }));
  const s = await setup({ config: JSON.stringify({ version: 1, agents: entries }), github: { pullFiles: ['counterfact.yml'], pull: { baseSha: 'pr-base' }, compare: { files: [], complete: true, mergeBaseSha: 'pr-base' } } });
  if (picking) s.deps.env.CF_CI_FILE_PICKING = picking;
  s.gh.getFileContent = async (path, ref) => {
    assert.equal(path, 'counterfact.yml'); assert.equal(ref, 'pr-base');
    return JSON.stringify({ version: 1, agents: entries.slice(0, 2) });
  };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  assert.match(s.gh.comments[0].body, /### C/);
  assert.doesNotMatch(s.gh.comments[0].body, /### A|### B/);
});

test('a formatting-only config edit starts no analysis or sign-in', async () => {
  const s = await setup({ github: { pullFiles: ['counterfact.yml'], pull: { baseSha: 'pr-base' }, compare: { files: [], complete: true, mergeBaseSha: 'pr-base' } } });
  const head = await readFile(join(s.workspace, 'counterfact.yml'), 'utf8');
  s.gh.getFileContent = async () => head + '\n# No configuration changes.\n';
  s.deps.fetch = async () => { assert.fail('unchanged agents must not sign in'); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 0);
  assert.match(s.gh.comments[0].body, /does not change/);
});

for (const concurrent of [false, true]) test(`PR config selection uses the merge base when main diverges, same config change on main: ${concurrent}`, async () => {
  const agent = role => ({ name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role }] });
  const b = { name: 'B', files: [{ path: 'b.md', role: 'prompt' }] };
  const base = { version: 1, agents: [agent('prompt')] };
  const head = { version: 1, agents: concurrent ? [agent('other')] : [agent('prompt'), b] };
  const main = { version: 1, agents: [agent('other')] };
  const s = await setup({ config: JSON.stringify(head), github: { pullFiles: ['counterfact.yml'], pull: { baseSha: 'main-tip' } } });
  s.gh.compareFiles = async (before, after) => {
    if (before === 'main-tip') { assert.equal(after, 'abc123456789'); return { files: ['counterfact.yml'], complete: true, mergeBaseSha: 'merge-base' }; }
    return { files: [], complete: true };
  };
  s.gh.getFileContent = async (_path, ref) => JSON.stringify(ref === 'merge-base' ? base : main);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  assert.match(s.gh.comments[0].body, concurrent ? /### A/ : /### B/);
  if (!concurrent) assert.doesNotMatch(s.gh.comments[0].body, /### A/);
});

test('config changes still check an agent with a newly listed missing path before sign-in', async () => {
  const s = await setup({ config: JSON.stringify({ version: 1, agents: [
    { name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: 'prompt' }] },
    { name: 'B', files: [{ path: 'missing.md', role: 'prompt' }] },
  ] }), github: { pullFiles: ['counterfact.yml'], pull: { baseSha: 'pr-base' }, compare: { files: [], complete: true, mergeBaseSha: 'pr-base' } } });
  s.gh.getFileContent = async () => JSON.stringify({ version: 1, agents: [
    { name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: 'prompt' }] },
    { name: 'B', files: [{ path: 'b.md', role: 'prompt' }] },
  ] });
  s.deps.fetch = async () => { assert.fail('invalid paths must fail before sign-in'); };
  assert.equal(await run(s.deps), 1);
  assert.equal(s.calls.length, 0);
  assert.match(s.gh.comments[0].body, /Agent "B" lists missing.md/);
});

for (const invalid of [false, true]) test(`unreadable base config checks all agents safely, invalid YAML: ${invalid}`, async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['counterfact.yml'], pull: { baseSha: 'pr-base' }, compare: { files: [], complete: true, mergeBaseSha: 'pr-base' } } });
  s.gh.getFileContent = async () => { if (invalid) return ': ['; throw new GitHubError(404, 'Missing base config'); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.match(s.gh.comments[0].body, /### A[\s\S]*### B/);
});

test('config selection off switch skips config-only edits and preserves named-file checks', async () => {
  const s = await setup({ github: { pullFiles: ['counterfact.yml'] } });
  s.deps.env.CF_ACTION_CONFIG_CHANGES = 'false';
  s.gh.getFileContent = async () => { assert.fail('disabled selection must not read old configs'); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 0);
  s.gh.listPullFiles = async () => ['counterfact.yml', 'skills/counterfact/SKILL.md'];
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
});

test('another default-branch agent config change does not make A stale on repeated checks', async () => {
  const s = await setup({ github: { compare: { files: ['counterfact.yml'], complete: true } } });
  s.gh.getFileContent = async (path, ref) => {
    assert.equal(path, 'counterfact.yml');
    return JSON.stringify({ version: 1, agents: [
      { name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: 'prompt' }] },
      { name: 'B', files: [{ path: ref === 'head-main' ? 'new-b.md' : 'b.md', role: 'prompt' }] },
    ] });
  };
  for (let i = 0; i < 2; i++) {
    assert.equal(await run(s.deps), 0);
    assert.doesNotMatch(s.gh.comments[0].body, /changed after that commit|could not verify/);
  }
});

test('freshness compares default-branch entries rather than the PR configuration', async () => {
  const s = await setup({ github: { compare: { files: ['counterfact.yml'], complete: true } } });
  s.gh.getFileContent = async () => JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'different-on-main.md', role: 'other' }] }] });
  assert.equal(await run(s.deps), 0);
  assert.doesNotMatch(s.gh.comments[0].body, /changed after that commit/);
});

test('unavailable default-branch config comparison reports uncertainty and retains findings', async () => {
  const s = await setup({ failOnNew: 'true', github: { compare: { files: ['counterfact.yml'], complete: true } } });
  s.gh.getFileContent = async () => { throw new GitHubError(500, 'Unavailable config'); };
  assert.equal(await run(s.deps), 1);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
  assert.match(s.gh.comments[0].body, /freshness could not be verified/);
  assert.doesNotMatch(s.gh.comments[0].body, /changed after that commit/);
});

test('config selection off switch also restores file-only freshness checks', async () => {
  const s = await setup({ github: { compare: { files: ['counterfact.yml'], complete: true } } });
  s.deps.env.CF_ACTION_CONFIG_CHANGES = 'false';
  s.gh.getFileContent = async () => { assert.fail('disabled selection must not compare configuration'); };
  assert.equal(await run(s.deps), 0);
  assert.doesNotMatch(s.gh.comments[0].body, /changed after that commit|could not be verified/);
});

test('ordinary PR selection does not validate or run an untouched neighbour', async () => {
  const config = JSON.stringify({ version: 1, agents: [
    { name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: 'prompt' }] },
    { name: 'B', files: [{ path: 'missing-agent.md', role: 'prompt' }] },
  ] });
  const s = await setup({ config });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  assert.match(s.gh.comments[0].body, /### A/);
  assert.doesNotMatch(s.gh.comments[0].body, /### B|missing-agent/);
});

test('daily selection checks every agent without consulting PR changes', async () => {
  const s = await setup({ mode: 'daily', agents: 2, fixtures: ['daily-recorded'], github: { pullFiles: [] } });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.equal(parseSections(s.gh.issues[0].body).size, 2);
  assert.ok(!s.gh.calls.some(call => call.method === 'listPullFiles'));
});

function prSection(body, name) {
  return body.split(`\n\n### ${name}\n\n`)[1]?.split('\n\n### ')[0];
}
async function nextFixtures(s, fixtures) {
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(fixtures)).env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
}

const partialFailures = [
  ['service-unavailable', 0, /CLI reported a service error/],
  ['input-empty-token', 1, /CLI reported an error/],
  ['done-without-ci', 0, /Action could not read the result/],
  ['out-of-runs', 0, /This check didn't run:/],
  ['run-capacity', 0, /Counterfact is still at capacity/],
];
for (const [failedFixture, exit, status] of partialFailures) test(`partial rerun retains B's New and Fixed findings after ${failedFixture}`, async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  const previousB = prSection(s.gh.comments[0].body, 'B');
  s.deps.target.headSha = 'def567890123';
  await nextFixtures(s, ['pr-no-new', failedFixture]);
  assert.equal(await run(s.deps), exit);
  assert.equal(s.gh.comments.length, 1);
  const body = s.gh.comments[0].body, b = prSection(body, 'B');
  assert.match(prSection(body, 'A'), /No new problems found/);
  assert.doesNotMatch(prSection(body, 'A'), /Approval is missing|last check that ran/);
  assert.match(failedFixture === 'run-capacity' ? body : b, status);
  assert.match(b, /The findings below are from the last check that ran\./);
  assert.match(b, /Counterfact checked commit `abc1234`\./);
  assert.ok(b.endsWith(previousB), 'the prior New and Fixed lists, locations, and explanations survive intact');
  assert.match(body, /Counterfact checked commit `def5678`\./);
  assert.doesNotMatch(body, /this pull request was not checked/);
});

test('a partial timeout retains the earlier findings and names the failed agent', async t => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['pr-no-new']);
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => timeout(fn, s.calls.length === 4 && [900000, 10000].includes(ms) ? 1 : ms, ...args));
  s.deps.cli.spawn = (...args) => {
    if (s.calls.length === 3) args[2].env.CF_FAKE_CLI_HANG = '1';
    s.calls.push(args); return spawn(...args);
  };
  assert.equal(await run(s.deps), 0);
  const b = prSection(s.gh.comments[0].body, 'B');
  assert.match(b, /The check for B stopped because the analysis exceeded its 15-minute time limit/);
  assert.match(b, /Approval is missing/);
  assert.match(b, /Two rules conflict/);
});

test('repeated partial failures keep the original commit and replace the previous status', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  s.deps.target.headSha = 'def567890123';
  await nextFixtures(s, ['pr-no-new', 'service-unavailable']);
  assert.equal(await run(s.deps), 0);
  s.deps.target.headSha = 'fed987654321';
  await nextFixtures(s, ['pr-no-new', 'input-empty-token']);
  assert.equal(await run(s.deps), 1);
  const b = prSection(s.gh.comments[0].body, 'B');
  assert.match(b, /CLI reported an error/);
  assert.doesNotMatch(b, /CLI reported a service error|def5678/);
  assert.match(b, /Counterfact checked commit `abc1234`/);
  assert.equal(b.split('The findings below are from the last check that ran.').length - 1, 1);
  assert.equal(b.split('Approval is missing').length - 1, 1);
  await nextFixtures(s, ['pr-no-new']);
  assert.equal(await run(s.deps), 0);
  assert.doesNotMatch(s.gh.comments[0].body, /last check that ran|abc1234|CLI reported an error|Approval is missing/);
});

const cleanA = "No new problems found in the agent's files.\n\n**Fixed by this pull request**\n\n**Low** · Two rules conflict\\\n`skills/counterfact/SKILL.md`, line 31\n\n<details><summary>Why</summary>\n\nLine 31 says always ask, and line 40 says never ask.\n\n</details>";
test('partial failures with failure posts disabled restore the previous full comment body', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  s.deps.env.CF_ACTION_FAILURE_POSTS = 'false';
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['pr-no-new', 'service-unavailable']);
  assert.equal(await run(s.deps), 0);
  const body = s.gh.comments[0].body;
  assert.equal(body, '<!-- counterfact-action -->\n\n## Counterfact\n\nCounterfact checked commit `abc1234`.\n\n### A\n\n' +
    cleanA + '\n\n### B\n\nCounterfact was unavailable; this pull request was not checked. ' + discussionsHelp);
});

for (const switches of [
  { CF_ACTION_PARTIAL_RESULTS: 'false' },
  { CF_ACTION_RUNOUT_ONCE: 'false', CF_ACTION_CAPACITY_WAIT: 'false' },
]) test(`partial result off switches restore the full two-agent comment: ${JSON.stringify(switches)}`, async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  Object.assign(s.deps.env, switches);
  assert.equal(await run(s.deps), 0);
  s.deps.target.headSha = 'def567890123';
  await nextFixtures(s, ['pr-no-new', 'service-unavailable']);
  assert.equal(await run(s.deps), 0);
  const failure = switches.CF_ACTION_PARTIAL_RESULTS
    ? 'The check for B could not finish because the CLI reported a service error.\n\nconsole\\_unavailable ' + discussionsHelp
    : 'Counterfact was unavailable; this pull request was not checked. ' + discussionsHelp;
  assert.equal(s.gh.comments[0].body, '<!-- counterfact-action -->\n\n## Counterfact\n\nCounterfact checked commit `def5678`.\n\n### A\n\n' +
    cleanA + '\n\n### B\n\n' + failure);
});

for (const switches of [
  { CF_ACTION_PARTIAL_RESULTS: 'false' },
  { CF_ACTION_FAILURE_POSTS: 'false' },
  { CF_ACTION_RUNOUT_ONCE: 'false', CF_ACTION_CAPACITY_WAIT: 'false' },
]) test(`partial allowance off switches restore the full two-agent comment: ${JSON.stringify(switches)}`, async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  Object.assign(s.deps.env, switches);
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['pr-no-new', 'out-of-runs']);
  assert.equal(await run(s.deps), 0);
  const legacy = switches.CF_ACTION_RUNOUT_ONCE === 'false';
  const marker = legacy ? '' : '<!-- counterfact-action:refusal:cGVyaW9kOjIwMjctMDEtMDFUMDg6MDA6MDAuMDAwWg -->\n\n';
  const refusal = legacy
    ? 'This pull request was not checked: the account has used all its Counterfact runs for this period.'
    : "This check didn't run: this account has used its 3 runs for this month.";
  assert.equal(s.gh.comments[0].body, '<!-- counterfact-action -->\n\n' + marker + '## Counterfact\n\nCounterfact checked commit `abc1234`.\n\n### A\n\n' + cleanA +
    '\n\n### B\n\n' + refusal + ' Runs are available again on January 1 at 12:00 AM Pacific. [Choose a plan](https://app.counterfactlabs.example/plan).');
});

test('failure posts disabled show the budget reason without calling it an outage', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  s.deps.env.CF_ACTION_FAILURE_POSTS = 'false';
  let time = s.deps.now();
  s.deps.now = () => time;
  s.deps.cli.spawn = (...args) => { time += 26 * 60_000; s.calls.push(args); return spawn(...args); };
  assert.equal(await run(s.deps), 0);
  assert.equal(prSection(s.gh.comments[0].body, 'B'), "Counterfact reached this check's 25-minute time limit, so B was not checked. " + discussionsHelp);
});

test('legacy retained findings without a commit never inherit a newer comment commit', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  const previousB = prSection(s.gh.comments[0].body, 'B');
  s.gh.comments[0].body = s.gh.comments[0].body.replace('`abc1234`', '`def5678`').replace('### B\n\n', '### B\n\nThe findings below are from the last check that ran.\n\n');
  s.deps.target.headSha = 'fed987654321';
  await nextFixtures(s, ['pr-no-new', 'done-without-ci']);
  assert.equal(await run(s.deps), 0);
  const b = prSection(s.gh.comments[0].body, 'B');
  assert.ok(b.endsWith(previousB));
  assert.match(b, /The findings below are from the last check that ran/);
  assert.doesNotMatch(b, /Counterfact checked commit|def5678|fed9876/);
});

test('both off switches retain the legacy replacement behavior when every agent fails', async () => {
  const s = await setup();
  s.deps.env.CF_ACTION_RUNOUT_ONCE = 'false';
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['service-unavailable']);
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /Counterfact was unavailable; this pull request was not checked/);
  assert.doesNotMatch(s.gh.comments[0].body, /Approval is missing|last check that ran/);
});

test('a completed neighbour replaces its old findings even when the first agent fails', async () => {
  const s = await setup({ agents: 2, fixtures: ['pr-new-and-fixed', 'pr-no-new'], github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['done-without-ci', 'pr-new-and-fixed']);
  assert.equal(await run(s.deps), 0);
  assert.match(prSection(s.gh.comments[0].body, 'B'), /Approval is missing/);
  assert.doesNotMatch(prSection(s.gh.comments[0].body, 'B'), /No new problems found|last check that ran/);
});

test('partial failure without previous results keeps the current failure without inventing earlier results', async () => {
  const s = await setup({ agents: 2, fixtures: ['pr-no-new', 'done-without-ci'], github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  const b = prSection(s.gh.comments[0].body, 'B');
  assert.match(b, /Action could not read the result/);
  assert.doesNotMatch(b, /last check that ran|Approval is missing/);
});

test('preserved findings do not retain an obsolete fail-on-new failure', async () => {
  const s = await setup({ agents: 2, failOnNew: 'true', github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 1);
  await nextFixtures(s, ['pr-no-new', 'done-without-ci']);
  assert.equal(await run(s.deps), 0);
  const body = s.gh.comments[0].body;
  assert.match(prSection(body, 'B'), /Approval is missing/);
  assert.doesNotMatch(body, /fail-on-new is true/);
});

test('finding explanations that quote a fail-on-new message do not hide the next agent', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  const output = await fixture('pr-new-and-fixed');
  output.stdout.findings[0].explanation = 'Example output:\n\nThis pull request adds 2 new Counterfact findings, and fail-on-new is true.\n\nKeep this example in the finding.';
  const file = join(s.deps.tempDir, 'quoted-footer.json'); await writeFile(file, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['pr-no-new', 'done-without-ci']);
  assert.equal(await run(s.deps), 0);
  assert.match(prSection(s.gh.comments[0].body, 'B'), /Approval is missing/);
});

test('mixed unsuccessful agents keep their own findings when refusal headings move to the end', async () => {
  const config = JSON.stringify({ version: 1, agents: ['A', 'B', 'C', 'D'].map(name => ({ name, files: [{ path: 'b.md', role: 'prompt' }] })) });
  const s = await setup({ config, github: { pullFiles: ['b.md'] } });
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['pr-no-new', 'done-without-ci', 'input-empty-token', 'out-of-runs']);
  assert.equal(await run(s.deps), 1);
  const body = s.gh.comments[0].body;
  for (const name of ['B', 'C', 'D']) {
    assert.match(prSection(body, name), /Approval is missing/);
    assert.match(prSection(body, name), /Two rules conflict/);
    assert.equal(body.split(`### ${name}\n\n`).length - 1, 1);
  }
  assert.match(prSection(body, 'B'), /Action could not read the result/);
  assert.match(prSection(body, 'C'), /CLI reported an error/);
  assert.match(prSection(body, 'D'), /This check didn't run:/);
  assert.equal(body.split('[Choose a plan]').length - 1, 1);
});

test('multiple refused agents each show their latest status before the retained findings', async () => {
  const config = JSON.stringify({ version: 1, agents: ['A', 'B', 'C'].map(name => ({ name, files: [{ path: 'b.md', role: 'prompt' }] })) });
  const s = await setup({ config, github: { pullFiles: ['b.md'] } });
  assert.equal(await run(s.deps), 0);
  await nextFixtures(s, ['pr-no-new', 'out-of-runs']);
  assert.equal(await run(s.deps), 0);
  const body = s.gh.comments[0].body;
  for (const name of ['B', 'C']) {
    const section = prSection(body, name);
    assert.match(section.split('The findings below')[0], /no runs were available|This check didn't run:/);
    assert.match(section, /Approval is missing/);
  }
  assert.equal(body.split('[Choose a plan]').length - 1, 1);
  assert.equal(body.split('This check didn\'t run:').length - 1, 1);
});

test('a completed empty result removes old findings during a partial failure', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  assert.equal(await run(s.deps), 0);
  const output = await fixture('pr-no-new');
  Object.assign(output.stdout, { analyzedFiles: [], findings: [], fixedFindings: [], newFindingIds: [], fixedFindingIds: [] });
  const file = join(s.deps.tempDir, 'empty-result.json'); await writeFile(file, JSON.stringify(output));
  await nextFixtures(s, ['done-without-ci']);
  s.deps.env.CF_FAKE_CLI_FIXTURES = `${file},${s.deps.env.CF_FAKE_CLI_FIXTURES}`;
  assert.equal(await run(s.deps), 0);
  assert.match(prSection(s.gh.comments[0].body, 'A'), /This agent has no files to check/);
  assert.doesNotMatch(prSection(s.gh.comments[0].body, 'A'), /Approval is missing|Two rules conflict|last check that ran/);
});

for (const enabled of [true, false]) test(`service-only retries honor the documented total bound, capacity waiting ${enabled}`, async () => {
  const s = await setup({ fixtures: ['service-unavailable', 'pr-no-new'] });
  if (!enabled) s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  const start = Date.parse('2026-12-18T20:00:00Z'); let time = start;
  s.deps.now = () => time;
  s.deps.sleep = async ms => { s.sleeps.push(ms); time += ms; };
  s.deps.cli.spawn = (...args) => {
    time += s.calls.length === 0 ? 240000 : 900000;
    s.calls.push(args); return spawn(...args);
  };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.deepEqual(s.sleeps, [15000]);
  assert.equal(time - start, 1155000, 'four minutes, fifteen seconds of backoff, and a fifteen-minute attempt');
  assert.ok(time - start <= 1200000, 'the documented twenty-minute bound for service-only attempts and waits');
});

test('first monthly refusal opens an issue even without findings', async () => {
  const s = await setup({ mode: 'daily' });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.ok(s.gh.issues[0].body.includes("The daily check didn't run: this account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific."));
  assert.doesNotMatch(s.gh.issues[0].body, /findings below/);
  assert.equal(issueWrites(s.gh).length, 1);
});

test('second night of the same period writes nothing and preserves findings', async () => {
  const old = { ...await oldIssue(), state: 'open' };
  const s = await setup({ mode: 'daily', agents: 2, github: { issues: [old] } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const shown = s.gh.issues[0].body;
  assert.equal(parseSections(shown).get('A'), parseSections(old.body).get('A'));
  assert.match(shown, /findings below are from the last check/);
  setClock(s, '2026-12-19T20:00:00Z');
  await setRefusal(s, { message: 'this account has used its 20 runs for this billing period.', resetsAt: '2027-01-01T08:00:00.000Z' });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, shown);
  assert.equal(issueWrites(s.gh).length, 1);
});

test('a dismissed monthly refusal stays closed until the next period', async () => {
  const s = await setup({ mode: 'daily' });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const issue = s.gh.issues[0];
  assert.ok(issue);
  issue.state = 'closed';
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  assert.equal(issueWrites(s.gh).length, 1);
  await setRefusal(s, { message: 'This account has used its 20 runs for this billing period. Runs are available again on February 1 at 12:00 AM Pacific.', resetsAt: '2027-02-01T08:00:00Z' });
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'open');
  assert.match(issue.body, /used its 20 runs for this billing period\. Runs are available again on February 1 at 12:00 AM Pacific\./);
  assert.equal(issueWrites(s.gh).length, 2);
  assert.equal(await run(s.deps), 0);
  assert.equal(issueWrites(s.gh).length, 2);
});

for (const closedClean of [false, true]) test(`findings reopen a dismissed allowance-only issue, previously closed clean: ${closedClean}`, async () => {
  const issues = closedClean ? [{ number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) + '\n<!-- counterfact-action:closed-clean -->' }] : [];
  const s = await setup({ mode: 'daily', github: { issues } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const issue = s.gh.issues[0];
  assert.equal(issue.state, 'open');
  issue.state = 'closed';
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  assert.equal(issueWrites(s.gh).length, 1);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['run-capacity'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  assert.equal(issueWrites(s.gh).length, 2);
  assert.match(issue.body, /Counterfact is still at capacity/);
  setClock(s, '2027-01-01T20:00:00Z');
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(issue.state, 'open');
  assert.match(issue.body, /\*\*Findings\*\*/);
  assert.doesNotMatch(issue.body, /counterfact-action:(?:closed-clean|allowance-only)/);
  issue.state = 'closed';
  setClock(s, '2027-01-02T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
});

test('a partial recovery without findings preserves reopening after an allowance-only dismissal', async () => {
  const s = await setup({ mode: 'daily', agents: 2 });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const issue = s.gh.issues[0];
  issue.state = 'closed';
  setClock(s, '2026-12-19T20:00:00Z');
  const partial = await fakeOptions(['daily-recorded-clean', 'service-unavailable']);
  s.deps.env.CF_FAKE_CLI_FIXTURES = partial.env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  setClock(s, '2026-12-20T20:00:00Z');
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'open');
  assert.match(issue.body, /\*\*Findings\*\*/);
});

test('dismissing an allowance issue that still lists findings keeps later findings closed', async () => {
  const s = await setup({ mode: 'daily', github: { issues: [{ ...await oldIssue(), state: 'closed' }] } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const issue = s.gh.issues[0];
  assert.equal(issue.state, 'open');
  assert.match(issue.body, /\*\*Findings\*\*/);
  issue.state = 'closed';
  setClock(s, '2026-12-19T20:00:00Z');
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
});

for (const closedClean of [false, true]) test(`first monthly refusal reopens an existing closed issue, closed clean: ${closedClean}`, async () => {
  const old = { ...await oldIssue(), state: 'closed' };
  if (closedClean) old.body += '\n<!-- counterfact-action:closed-clean -->';
  const s = await setup({ mode: 'daily', github: { issues: [old] } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.equal(issueWrites(s.gh).length, 1);
});

test('a clean check clears the refusal, closes the issue, and remembers the period', async () => {
  const s = await setup({ mode: 'daily' });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  assert.ok(s.gh.issues[0]);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded-clean'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].state, 'closed');
  assert.doesNotMatch(s.gh.issues[0].body, /didn't run/);
  const shown = s.gh.issues[0].body;
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, shown);
  assert.equal(s.gh.issues[0].state, 'closed');
  assert.equal(issueWrites(s.gh).length, 2);
});

test('daily-limit refusal updates an open issue at most once per Pacific day', async () => {
  const s = await setup({ mode: 'daily', github: { issues: [{ ...await oldIssue(), state: 'open' }] } });
  await setRefusal(s, { code: 'daily_run_limit', message: "this account has used today's Counterfact run." });
  assert.equal(await run(s.deps), 0);
  const shown = s.gh.issues[0].body;
  setClock(s, '2026-12-19T03:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, shown);
  assert.equal(issueWrites(s.gh).length, 1);
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(issueWrites(s.gh).length, 2);
});

test('a PR refusal replies once per period even after a new commit', async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const shown = s.gh.comments[0].body;
  assert.equal(shown.split(monthlyMessage.replace(/^This/, 'this')).length - 1, 1);
  assert.ok(shown.includes("This check didn't run: this account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific."));
  s.deps.target.headSha = 'def567890123';
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments[0].body, shown);
  assert.equal(commentWrites(s.gh).length, 1);
  await setRefusal(s, { resetsAt: '2027-02-01T08:00:00Z' });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments.length, 1);
  assert.equal(commentWrites(s.gh).length, 2);
});

test('PR daily-limit replies follow the server reset period across Pacific dates', async () => {
  const s = await setup();
  await setRefusal(s, { code: 'daily_run_limit', message: "this account has used today's Counterfact run." });
  assert.equal(await run(s.deps), 0);
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, 1);
  await setRefusal(s, { code: 'daily_run_limit', resetsAt: '2027-01-02T08:00:00Z' });
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, 2);
});

test('PR results preserve refusal history across success and unrelated replies', async () => {
  const s = await setup();
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['pr-no-new'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /No new problems found/);
  s.deps.target.skip = 'fork';
  assert.equal(await run(s.deps), 0);
  s.deps.target.skip = null;
  const shown = s.gh.comments[0].body;
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments[0].body, shown);
  assert.equal(commentWrites(s.gh).length, 3);
});

test('an unchanged agent before a repeated refusal does not reopen a dismissed issue', async () => {
  const s = await setup({ mode: 'daily', agents: 2, github: { issues: [{ ...await oldIssue(), state: 'open' }] } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  s.gh.issues[0].state = 'closed';
  await setRefusal(s, { message: 'this account has used its 20 runs for this billing period.' });
  // An unchanged agent consumes no run, so the next agent can still be refused.
  const unchangedPath = (await fakeOptions(['daily-unchanged'])).env.CF_FAKE_CLI_FIXTURES;
  const refusalPath = s.deps.env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  s.deps.env.CF_FAKE_CLI_FIXTURES = `${unchangedPath},${refusalPath}`;
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].state, 'closed');
  assert.equal(issueWrites(s.gh).length, 1);
});

test('a daily-limit notice from the previous release is silent on the same day', async () => {
  const old = { ...await oldIssue(), state: 'open' };
  old.body = old.body.replace("<!-- counterfact-agent:", "The daily check on December 18, 2026 did not run: the account has used today's Counterfact run.\n\n<!-- counterfact-agent:");
  const s = await setup({ mode: 'daily', agents: 2, fixtures: ['daily-run-limit'], github: { issues: [old] } });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, old.body);
  assert.equal(issueWrites(s.gh).length, 0);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: missing reset times do not cause repeated refusal writes`, async () => {
  const s = await setup({ mode });
  await setRefusal(s, { message: undefined, resetsAt: null });
  assert.equal(await run(s.deps), 0);
  const body = mode === 'daily' ? s.gh.issues[0]?.body : s.gh.comments[0]?.body;
  assert.ok(body);
  assert.match(body, /the account has used all its Counterfact runs for this period\./);
  assert.doesNotMatch(body, /available again/);
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal((mode === 'daily' ? issueWrites(s.gh) : commentWrites(s.gh)).length, 1);
});
test('skip spends nothing and reads nothing',async()=>assert.equal(await run({target:{mode:'skip'}}),0));
test('fork request comments and notices without config or CLI',async()=>{const s=await setup();s.deps.target.skip='fork';s.deps.env.GITHUB_WORKSPACE='/absent';assert.equal(await run(s.deps),0);assert.equal(s.calls.length,0);assert.match(s.gh.comments[0].body,/forks yet/);assert.equal(s.annotations[0].kind,'notice');});
test('invalid counterfact.yml fails with fix message and no spend',async()=>{const s=await setup({config:'version: 2'});assert.equal(await run(s.deps),1);assert.equal(s.calls.length,0);assert.match(s.annotations[0].message,/version: 1/);});
test('no changed agent files posts a comment without requiring a token',async()=>{const s=await setup({token:'',github:{pullFiles:['README.md']}});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,0);assert.match(s.gh.comments[0].body,/does not change the agent files/);assert.ok(s.annotations.some(a=>a.message==='No agent files changed'));});
test('only changed agents run, from temp, with baseline and no max-dollars',async()=>{const s=await setup({agents:2});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,1);const args=JSON.parse((await readFile(s.deps.env.CF_FAKE_CLI_ARGV_LOG,'utf8')).trim());assert.equal(args.cwd,s.deps.tempDir);assert.deepEqual(args.args.slice(-3),['--json','--baseline','main']);assert.ok(!args.args.includes('--max-dollars'));const proposal=JSON.parse(await readFile(args.args[3],'utf8'));assert.equal(proposal.agentName,'A');assert.equal(args.args[1],s.workspace);});
test('deleted agent file fails before any CLI call',async()=>{const s=await setup({config:JSON.stringify({version:1,agents:[{name:'A',files:[{path:'deleted.md',role:'prompt'}]}]}),github:{pullFiles:['deleted.md']}});assert.equal(await run(s.deps),1);assert.equal(s.calls.length,0);assert.match(s.annotations[0].message,/deleted.md.*does not exist/);});
test('empty token without id-token permission fails after change detection',async()=>{const s=await setup({token:''});assert.equal(await run(s.deps),1);assert.equal(s.calls.length,0);assert.match(s.annotations[0].message,/id-token: write/);});
test('new findings post one comment and succeed',async()=>{const s=await setup();assert.equal(await run(s.deps),0);assert.equal(s.gh.comments.length,1);assert.match(s.gh.comments[0].body,/Approval is missing/);});
for(const [fixture,expected] of [['pr-new-and-fixed',1],['pr-no-baseline',0],['pr-no-new',0]])test(`fail-on-new true for ${fixture}`,async()=>{const s=await setup({fixtures:[fixture],failOnNew:'true'});assert.equal(await run(s.deps),expected);assert.equal(s.gh.comments.length,1);if(expected)assert.match(s.annotations.at(-1).message,/adds 1 new Counterfact finding/);});
test('ambiguous service failures retain five-minute retries and their diagnostic without dispatch',async()=>{const s=await setup({fixtures:['service-unreachable']});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,5);assert.deepEqual(s.sleeps,[15000,30000,60000,120000]);assert.ok(s.annotations.some(a=>a.kind==='warning'&&a.message.startsWith('Counterfact was unavailable,')));assert.match(s.gh.comments[0].body,/CLI reported a service error/);});
test('out of runs stops later agents and is not retried',async()=>{const s=await setup({fixtures:['out-of-runs'],agents:2,github:{pullFiles:['skills/counterfact/SKILL.md','b.md']}});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,1);assert.deepEqual(s.sleeps,[]);const b=s.gh.comments[0].body;assert.equal((b.match(/This check didn't run:/g)||[]).length,1);assert.equal((b.match(/\]\(https/g)||[]).length,1);assert.ok(b.includes('[Choose a plan](https://app.counterfactlabs.example/plan).'));});
test('missing origin fails with the CLI message',async()=>{const s=await setup({fixtures:['remote-required']});assert.equal(await run(s.deps),1);assert.match(s.annotations[0].message,/Git remote named origin/);assert.match(s.logs.join('\n'), /code=ci_remote_required reason=/);});
for(const [compare,stale] of [[{files:['README.md'],complete:true},false],[{files:['skills/counterfact/SKILL.md'],complete:true},true],[{files:[],complete:false},true]])test(`stale baseline ${JSON.stringify(compare)}`,async()=>{const s=await setup({github:{compare}});assert.equal(await run(s.deps),0);assert.equal(s.gh.comments[0].body.includes('changed after that commit'),stale);});
test('null baseline commit skips compare API',async()=>{const s=await setup({fixtures:['pr-baseline-commit-null']});assert.equal(await run(s.deps),0);assert.equal(s.gh.calls.filter(c=>c.method==='compareFiles').length,0);});
for(const [status,exit,kind] of [[403,1,'error'],[500,0,'warning']])test(`comment error ${status}`,async()=>{const s=await setup();s.gh.createIssueComment=async()=>{throw new GitHubError(status,'denied');};assert.equal(await run(s.deps),exit);assert.equal(s.annotations.at(-1).kind,kind);assert.match(s.annotations.at(-1).message,status===403?/pull-requests: write/:/could not post its comment/);});
test('daily records every agent and creates one issue',async()=>{const s=await setup({mode:'daily',agents:2,fixtures:['daily-recorded','daily-recorded-clean'],failOnNew:'true'});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,2);const log=(await readFile(s.deps.env.CF_FAKE_CLI_ARGV_LOG,'utf8')).trim().split('\n').map(JSON.parse);assert.ok(log.every(l=>l.args.at(-2)==='--record-baseline'&&l.args.at(-1)==='main'));assert.equal(s.gh.issues.length,1);assert.equal(parseSections(s.gh.issues[0].body).size,2);assert.deepEqual(s.annotations,[{kind:'notice',message:'Counterfact recorded a check of A on main.'},{kind:'notice',message:'Counterfact recorded a check of B on main.'}]);});
test('unchanged daily leaves the issue alone',async()=>{const baseline=(await fixture('daily-unchanged')).stdout.ci.baseline;const old={...await oldIssue(),body:renderIssue({previousBody:null,branch:'main',date:'December 17, 2026',agents:[await daily('A','daily-recorded',baseline.commit),await daily('B','daily-recorded',baseline.commit)]})};const s=await setup({mode:'daily',agents:2,fixtures:['daily-unchanged'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(s.gh.issues[0].body,old.body);assert.equal(s.gh.calls.filter(c=>c.method==='updateIssue').length,0);assert.deepEqual(s.annotations,[{kind:'notice',message:'A has not changed since its last recorded check, so no run was used.'},{kind:'notice',message:'B has not changed since its last recorded check, so no run was used.'}]);});
test('one changed daily agent updates only its section',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-unchanged','daily-recorded-clean'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(parseSections(s.gh.issues[0].body).get('A'),parseSections(old.body).get('A'));assert.match(parseSections(s.gh.issues[0].body).get('B'),/No problems found/);});
test('daily refusal keeps previous section and status line',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-recorded-clean','daily-run-limit'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(parseSections(s.gh.issues[0].body).get('B'),parseSections(old.body).get('B'));assert.ok(s.gh.issues[0].body.includes("this account has used today's run, and the Free plan includes 1 run a day."));});
test('superseded daily notices and keeps previous sections',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-superseded'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(s.gh.issues[0].body,old.body);assert.equal(s.annotations[0].message,'A later check of A on main was already recorded, so this check was saved without replacing it.');});
test('issue 403 fails with permission fix',async()=>{const s=await setup({mode:'daily',fixtures:['daily-recorded']});s.gh.createIssue=async()=>{throw new GitHubError(403,'denied');};assert.equal(await run(s.deps),1);assert.match(s.annotations.at(-1).message,/issues: write/);});
test('unexpected exception warns and succeeds',async()=>{const s=await setup();s.gh.listPullFiles=async()=>{throw new TypeError('broken');};assert.equal(await run(s.deps),0);assert.deepEqual(s.annotations,[{kind:'warning',message:'The Counterfact Action stopped unexpectedly, so nothing was checked: broken' + ' ' + discussionsHelp}]);});
test('token is redacted from annotations and rendered text',async()=>{for(const mode of ['pull_request','daily']){const s=await setup({mode,fixtures:[mode==='daily'?'daily-recorded':'pr-new-and-fixed']});const p=join(s.deps.tempDir,'token-fixture.json');const f=JSON.parse(await readFile(s.deps.env.CF_FAKE_CLI_FIXTURES,'utf8'));f.stdout.findings[0].title='contains '+s.deps.env.CF_ACTION_TOKEN;await writeFile(p,JSON.stringify(f));s.deps.env.CF_FAKE_CLI_FIXTURES=p;assert.equal(await run(s.deps),0);assert.doesNotMatch(JSON.stringify([s.annotations,s.gh.comments,s.gh.issues]),/cf_secret_action/);assert.doesNotMatch((s.gh.comments[0]?.body??s.gh.issues[0]?.body??'').replaceAll('\\','').replaceAll('\u2060',''),/cf_secret_action/,'the visible Markdown must not contain the token');}});
for (const mode of ['daily', 'pull_request']) test(`${mode}: no later agent starts after the analysis budget`,async()=>{
 const s=await setup({mode,agents:2,fixtures:[mode === 'daily' ? 'daily-recorded' : 'pr-new-and-fixed'],github:{pullFiles:['skills/counterfact/SKILL.md','b.md']}});let clock=Date.parse('2026-12-18T20:00:00Z');s.deps.now=()=>clock;
 s.deps.cli.spawn=(...args)=>{s.calls.push(args);clock+=26*60_000;return spawn(...args);};
 assert.equal(await run(s.deps),0);assert.equal(s.calls.length,1);assert.deepEqual(s.sleeps,[]);
 assert.deepEqual(s.annotations.at(-1),{kind:'warning',message:"Counterfact reached this check's 25-minute time limit, so B was not checked." + ' ' + discussionsHelp});
 assert.equal(mode==='daily'?s.gh.issues.length:s.gh.comments.length,1);
});
test('retry backoff does not cross the overall analysis deadline',async()=>{
 const config=JSON.stringify({version:1,agents:['A','B','C'].map(name=>({name,files:[{path:'b.md',role:'prompt'}]}))});
 const s=await setup({mode:'daily',config,fixtures:['daily-recorded','daily-recorded','run-capacity']});const start=Date.parse('2026-12-18T20:00:00Z');let clock=start;const advances=[900000,538000,1000];s.deps.now=()=>clock;
 s.deps.cli.spawn=(...args)=>{clock+=advances[s.calls.length]??0;s.calls.push(args);return spawn(...args);};s.deps.sleep=async n=>{s.sleeps.push(n);clock+=n;};
 assert.equal(await run(s.deps),0);assert.equal(s.calls.length,3);assert.deepEqual(s.sleeps,[]);assert.equal(clock-start,1439000);assert.deepEqual(s.annotations.at(-1),{kind:'warning',message:'Counterfact is still at capacity. Automatic retries have stopped to avoid repeating an analysis. The next daily check will try again automatically.'});
});
test('a CLI stopped by the remaining overall time reports the 25-minute warning', async t => {
  const s = await setup({ mode: 'daily', agents: 2, fixtures: ['daily-recorded'] });
  let clock = Date.parse('2026-12-18T20:00:00Z');
  s.deps.now = () => clock;
  const realSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, milliseconds, ...args) =>
    realSetTimeout(callback, milliseconds === 10_000 ? 1 : milliseconds, ...args));
  s.deps.cli.spawn = (...args) => {
    if (s.calls.length === 0) clock += 24 * 60_000 - 50;
    else { clock += 50; args[2].env.CF_FAKE_CLI_HANG = '1'; }
    s.calls.push(args);
    return spawn(...args);
  };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.deepEqual(s.sleeps, []);
  assert.deepEqual(s.annotations, [
    { kind: 'notice', message: 'Counterfact recorded a check of A on main.' },
    { kind: 'warning', message: "Counterfact reached this check's 25-minute time limit, so B was not checked." + ' ' + discussionsHelp },
  ]);
  assert.equal(s.gh.issues.length, 1);
});

test('the CLI process receives the Counterfact token and no GitHub token', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'] });
  Object.assign(s.deps.env, { CF_ACTION_GITHUB_TOKEN: 'ghs_action_fixture', GITHUB_TOKEN: 'ghs_env_fixture', GH_TOKEN: 'ghs_gh_fixture' });
  assert.equal(await run(s.deps), 0);
  const logged = JSON.parse((await readFile(s.deps.env.CF_FAKE_CLI_ARGV_LOG, 'utf8')).trim());
  assert.equal(logged.hasToken, true);
  for (const name of ['CF_ACTION_GITHUB_TOKEN', 'CF_ACTION_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN']) assert.ok(!logged.envKeys.includes(name), name);
});

test('a CLI that cannot be installed fails the job loudly before any analysis', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'] });
  const resolves = [];
  s.deps.cli.resolve = [process.execPath, '-e', 'process.exit(1)'];
  const spawnAnalysis = s.deps.cli.spawn;
  s.deps.cli.spawn = (...args) => { if (args[1].includes('process.exit(1)')) resolves.push(args); return spawnAnalysis(...args); };
  assert.equal(await run(s.deps), 1);
  assert.equal(resolves.length, 3);
  assert.equal(s.calls.length, 3);
  assert.deepEqual(s.sleeps, [15000, 30000]);
  assert.deepEqual(s.annotations, [{ kind: 'error', message: 'The Counterfact CLI 0.4.17 could not be installed from npm, so nothing was checked. Run the job again, and check that the runner can reach the npm registry. ' + discussionsHelp }]);
  assert.equal(s.gh.issues.length, 1);
  assert.match(s.gh.issues[0].body, /CLI 0.4.17 could not be installed/);
});

test('a CLI that installs runs the analysis', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'] });
  s.deps.cli.resolve = [process.execPath, '-e', ''];
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.equal(s.gh.issues.length, 1);
});

test('a slower daily run that started first cannot replace a later run in the issue', async () => {
  const open = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'open',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded')] }) };
  const later = await setup({ mode: 'daily', fixtures: ['daily-recorded-clean'], github: { issues: [open] } });
  assert.equal(await run(later.deps), 0);
  assert.equal(later.gh.issues[0].state, 'closed');
  const shown = later.gh.issues[0].body;
  const earlier = await setup({ mode: 'daily', fixtures: ['daily-recorded'], github: { issues: [{ number: 3, title: 'Counterfact: agent check', userType: 'Bot', body: shown }] } });
  setClock(earlier, '2026-12-18T19:59:00Z');
  assert.equal(await run(earlier.deps), 0);
  assert.equal(earlier.gh.issues[0].body, shown);
  const next = await setup({ mode: 'daily', fixtures: ['daily-unchanged'], github: { issues: [{ number: 3, title: 'Counterfact: agent check', userType: 'Bot', body: shown }] } });
  assert.equal(await run(next.deps), 0);
  assert.equal(next.gh.issues[0].body, shown);
  assert.match(parseSections(shown).get('A'), /No problems found/);
});

test('a clean daily check with no open issue stays quiet', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded-clean'] });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 0);
  assert.ok(!s.gh.calls.some(c => c.method === 'createIssue' || c.method === 'updateIssue'));
});

test('a clean daily check updates the open issue to show no findings and closes it', async () => {
  const old = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'open',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded')] }) };
  assert.ok(old.body.includes('**Findings**'));
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded-clean'], github: { issues: [old] } });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.gh.issues[0].state, 'closed');
  assert.ok(!s.gh.issues[0].body.includes('**Findings**'));
  assert.ok(s.gh.issues[0].body.includes("No problems found in the agent's files."));
});

test('a daily check with findings reopens an issue the action closed', async () => {
  const old = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) + '\n<!-- counterfact-action:closed-clean -->' };
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'], github: { issues: [old] } });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.gh.issues[0].state, 'open');
  assert.ok(s.gh.issues[0].body.includes('**Findings**'));
});

test('a daily check with findings updates an issue a maintainer closed without reopening it', async () => {
  const old = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) };
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'], github: { issues: [old] } });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].state, 'closed');
  assert.ok(s.gh.issues[0].body.includes('**Findings**'));
});

for (const fixture of ['daily-run-limit', 'service-unavailable', 'run-capacity']) {
  test(`${fixture} reports service failures and capacity waits in an issue`, async () => {
    const s = await setup({ mode: 'daily', fixtures: [fixture] });
    await run(s.deps);
    assert.equal(s.gh.issues.length, fixture === 'daily-run-limit' ? 0 : 1);
  });
  test(`${fixture} respects automatic closure and reopens for failures`, async () => {
    const old = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
      body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) + '\n<!-- counterfact-action:closed-clean -->' };
    const s = await setup({ mode: 'daily', fixtures: [fixture], github: { issues: [old] } });
    await run(s.deps);
    assert.equal(s.gh.issues[0].state, fixture === 'service-unavailable' ? 'open' : 'closed');
    assert.equal(issueWrites(s.gh).length, fixture === 'daily-run-limit' ? 0 : 1);
  });
}

const oidcCredential = 'cfc1.' + 'b'.repeat(43);
function oidcSetup(options, exchange) {
  return setup({ token: '', ...options }).then(s => {
    const masked = [], summary = [];
    Object.assign(s.deps.env, { CF_FAKE_CLI_ECHO_AUTH: '1', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://pipelines.example.test/idtoken', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request-bearer', GITHUB_STEP_SUMMARY: join(s.deps.tempDir, 'summary.md') });
    s.deps.mask = value => masked.push(value);
    s.deps.appendFile = async (_path, text) => { summary.push(text); };
    s.deps.fetch = async url => url.startsWith('https://pipelines.example.test/') ? Response.json({ value: 'jwt' }) : Response.json(exchange);
    return { ...s, masked, summary };
  });
}

for (const [enabled, elapsed, tokenDuration, exchangeDuration, expected] of [
  ['true', 0, 12_000, 20_000, [15_000, 30_000]],
  ['false', 0, 12_000, 20_000, [15_000, 30_000]],
  ['true', 1_420_000, 12_000, 0, [15_000, 8_000]],
  ['true', 1_430_000, 4_000, 0, [10_000, 6_000]],
  ['false', 1_430_000, 4_000, 0, [15_000, 30_000]],
]) test(`sign-in request timeouts with capacity waiting ${enabled}, elapsed ${elapsed} ms`, async t => {
  const s = await oidcSetup({}, { status: 'connected', token: oidcCredential });
  s.deps.env.CF_ACTION_CAPACITY_WAIT = enabled;
  let time = s.deps.now();
  s.deps.now = () => time;
  const listPullFiles = s.gh.listPullFiles;
  s.gh.listPullFiles = async (...args) => { time += elapsed; return listPullFiles(...args); };
  const timeouts = [];
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', milliseconds => { timeouts.push(milliseconds); return timeout(milliseconds); });
  s.deps.fetch = async url => {
    const github = url.startsWith('https://pipelines.example.test/');
    time += github ? tokenDuration : exchangeDuration;
    return Response.json(github ? { value: 'jwt' } : { status: 'connected', token: oidcCredential });
  };
  assert.equal(await run(s.deps), 0);
  assert.deepEqual(timeouts, expected);
  assert.equal(s.calls.length, 1);
});

test('without a secret or id-token permission the job fails and names the line to add', async () => {
  const s = await setup({ token: '' });
  assert.equal(await run(s.deps), 1);
  assert.equal(s.calls.length, 0);
  assert.deepEqual(s.annotations, [{ kind: 'error', message: 'Counterfact could not sign in because the workflow cannot request a GitHub identity token. Add id-token: write under permissions in the workflow file.' + ' ' + discussionsHelp }]);
});

test('a connected repository runs the CLI with the exchanged credential, masked and redacted', async () => {
  const s = await oidcSetup({ mode: 'daily', fixtures: ['daily-recorded'] }, { status: 'connected', token: oidcCredential });
  assert.equal(await run(s.deps), 0);
  const logged = JSON.parse((await readFile(s.deps.env.CF_FAKE_CLI_ARGV_LOG, 'utf8')).trim());
  assert.equal(logged.token, oidcCredential);
  for (const name of ['ACTIONS_ID_TOKEN_REQUEST_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_URL']) assert.ok(!logged.envKeys.includes(name), name);
  assert.deepEqual(s.masked, [oidcCredential]);
  assert.equal(s.gh.issues.length, 1);
});

for (const mode of ['pull_request', 'daily']) test(`${mode}: an unconnected repository posts the connect link and runs nothing`, async () => {
  const url = 'https://app.counterfactlabs.com/ci/connect?ref=abc.def';
  const s = await oidcSetup({ mode, fixtures: [mode === 'daily' ? 'daily-recorded' : 'pr-new-and-fixed'] }, { status: 'not_connected', connectUrl: url });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 0);
  const sentence = `[Connect this repository to a Counterfact account](${url}) to start checks.`;
  assert.deepEqual(s.summary, [sentence + '\n']);
  assert.deepEqual(s.annotations, [{ kind: 'notice', message: `Connect this repository to a Counterfact account to start checks: ${url}` }]);
  const body = mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body;
  assert.ok(body.includes(sentence));
  if (mode === 'daily') assert.equal(s.gh.issues[0].title, 'Counterfact: agent check');
});

test('an unconnected daily run leaves a closed issue closed and updates an open one once', async () => {
  const url = 'https://app.counterfactlabs.com/ci/connect?ref=abc.def';
  const closed = { ...(await oldIssue()), state: 'closed' };
  let s = await oidcSetup({ mode: 'daily', github: { issues: [closed] } }, { status: 'not_connected', connectUrl: url });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, closed.body);
  const open = { ...(await oldIssue()), state: 'open' };
  s = await oidcSetup({ mode: 'daily', github: { issues: [open] } }, { status: 'not_connected', connectUrl: url });
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.issues[0].body, /Connect this repository/);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.calls.filter(c => c.method === 'updateIssue').length, 1);
});

test('a failed sign-in warns and succeeds without running', async () => {
  const s = await oidcSetup({}, { error: 'nope' });
  s.deps.fetch = async url => url.startsWith('https://pipelines.example.test/') ? Response.json({ value: 'jwt' }) : Response.json({ error: 'The GitHub Actions token was not accepted.' }, { status: 401 });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 0);
  assert.deepEqual(s.annotations, [{ kind: 'warning', message: 'Counterfact could not sign in, so nothing was checked: The GitHub Actions token was not accepted.' + ' ' + discussionsHelp }]);
});

test('a checked PR result retains the reason and reset when updating a known refusal', async () => {
  const s = await setup({ agents: 2, failOnNew: 'true', github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const refusedPath = s.deps.env.CF_FAKE_CLI_FIXTURES;
  const resultPath = (await fakeOptions(['pr-new-and-fixed'])).env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  s.deps.env.CF_FAKE_CLI_FIXTURES = `${resultPath},${refusedPath}`;
  assert.equal(await run(s.deps), 1);
  const body = s.gh.comments[0].body;
  assert.match(body, /### A\n\n\*\*New in this pull request\*\*/);
  assert.match(body, /Approval is missing/);
  assert.match(body, /### B\n\nThis check didn't run: this account has used its 3 runs for this month\. Runs are available again on January 1 at 12:00 AM Pacific\./);
  assert.equal((body.match(/This check didn't run:/g) ?? []).length, 1);
  assert.equal(s.gh.comments.length, 1);
  assert.equal(commentWrites(s.gh).length, 2);
  s.deps.target.headSha = 'def567890123';
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  assert.equal(await run(s.deps), 1);
  assert.match(s.gh.comments[0].body, /Counterfact checked commit `def5678`\./);
  assert.match(s.gh.comments[0].body, /### B\n\nThis check didn't run:/);
  assert.equal((s.gh.comments[0].body.match(/Runs are available again on January 1 at 12:00 AM Pacific\./g) ?? []).length, 1);
  assert.equal(s.gh.comments.length, 1);
});

test('a near-limit PR reply counts omitted explanations once after reserving period history', async () => {
  const s = await setup();
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const output = await fixture('pr-new-and-fixed');
  output.stdout.findings = Array.from({ length: 1000 }, (_, i) => ({ id: String(i), title: `Finding ${i}`, file: null, line: null, explanation: 'why' }));
  output.stdout.newFindingIds = output.stdout.findings.map(finding => finding.id);
  output.stdout.fixedFindings = [];
  output.stdout.fixedFindingIds = [];
  const path = join(s.deps.tempDir, 'large-result.json');
  await writeFile(path, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = path;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments.length, 1);
  const body = s.gh.comments[0].body;
  assert.ok(body.length <= 60_000);
  assert.match(body, /<!-- counterfact-action:refusal:/);
  assert.equal((body.match(/^Finding /gm) ?? []).length, 1000);
  const omitted = [...body.matchAll(/(\d+) more explanations were left out because this text reached GitHub's size limit\./g)];
  assert.equal(omitted.length, 1);
  const explanations = (body.match(/<details>/g) ?? []).length;
  assert.equal(Number(omitted[0][1]), 1000 - explanations);
  assert.equal(explanations, (body.match(/<\/details>/g) ?? []).length);
});

for (const mode of ['daily', 'pull_request']) for (const timezone of ['UTC', 'Pacific/Auckland']) test(`${mode}: missing resets allow a fresh notice in the next Pacific month with host ${timezone}`, async t => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = timezone;
  t.after(() => { if (previousTimezone === undefined) delete process.env.TZ; else process.env.TZ = previousTimezone; });
  const s = await setup({ mode });
  await setRefusal(s, { message: undefined, resetsAt: null });
  setClock(s, '2027-01-01T07:59:00Z');
  assert.equal(await run(s.deps), 0);
  setClock(s, '2027-01-01T08:01:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal((mode === 'daily' ? issueWrites(s.gh) : commentWrites(s.gh)).length, 2);
});

test('a PR daily refusal without a reset gets a fresh notice on the next Pacific day', async () => {
  const s = await setup();
  await setRefusal(s, { code: 'daily_run_limit', resetsAt: null });
  assert.equal(await run(s.deps), 0);
  setClock(s, '2026-12-19T03:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, 1);
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, 2);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: the off switch restores the previous refusal output exactly`, async () => {
  const s = await setup({ mode, agents: 2, fixtures: ['out-of-runs'], github: { issues: mode === 'daily' ? [{ ...await oldIssue(), state: 'open' }] : [], pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  s.deps.env.CF_ACTION_RUNOUT_ONCE = 'false';
  const expected = await readFile(new URL(`./fixtures/legacy/${mode === 'daily' ? 'daily' : 'pr'}-refusal.md`, import.meta.url), 'utf8');
  assert.equal(await run(s.deps), 0);
  assert.equal(mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body, expected);
  assert.equal(await run(s.deps), 0);
  assert.equal((mode === 'daily' ? issueWrites(s.gh) : commentWrites(s.gh)).length, mode === 'daily' ? 1 : 2);
});

test('both off switches restore the previous outage and refusal output exactly', async () => {
  const s = await setup({ mode: 'daily', agents: 2, fixtures: [...Array(5).fill('service-unavailable'), 'out-of-runs'], github: { issues: [{ ...await oldIssue(), state: 'open' }] } });
  s.deps.env.CF_ACTION_RUNOUT_ONCE = 'false';
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  const legacy = await readFile(new URL('./fixtures/legacy/daily-refusal.md', import.meta.url), 'utf8');
  const expected = legacy.replace('\n\nThe daily check on December 18, 2026 did not run:', '\n\nThe daily check on December 18, 2026 could not run because Counterfact was unavailable. The findings below are from the last check that ran. ' + discussionsHelp + '\n\nThe daily check on December 18, 2026 did not run:');
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, expected);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.calls.length, 6);
  assert.ok(!s.logs.some(line => line.startsWith('Counterfact is at capacity,')));
  assert.ok(s.annotations.some(a => a.message.startsWith('Counterfact did not check B:')));
});

for (const state of [null, 'closed']) test(`the off switch does not open or reopen an allowance issue: ${state}`, async () => {
  const issues = state ? [{ ...await oldIssue(), state }] : [];
  const s = await setup({ mode: 'daily', fixtures: ['out-of-runs'], github: { issues } });
  s.deps.env.CF_ACTION_RUNOUT_ONCE = 'false';
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, state ? 1 : 0);
  if (state) assert.equal(s.gh.issues[0].state, 'closed');
});

test('new daily findings after a clean closure clear the automatic closure marker despite a repeated refusal', async () => {
  const s = await setup({ mode: 'daily', agents: 2 });
  await setRefusal(s);
  const refusalPath = s.deps.env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded-clean'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  const issue = s.gh.issues[0];
  assert.equal(issue.state, 'closed');
  assert.ok(issue.body.endsWith('<!-- counterfact-action:closed-clean -->'));
  const resultPath = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  s.deps.env.CF_FAKE_CLI_FIXTURES = `${resultPath},${refusalPath}`;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'open');
  assert.doesNotMatch(issue.body, /counterfact-action:closed-clean/);
  issue.state = 'closed';
  setClock(s, '2026-12-19T20:00:00Z');
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
});

const folderConfig = JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'skills/counterfact' }] }] });
test('a new file inside a listed folder selects the agent and the check skips links and excluded folders', async () => {
  const s = await setup({ config: folderConfig, github: { pullFiles: ['skills/counterfact/new.md'] } });
  await writeFile(join(s.workspace, 'skills/counterfact/new.md'), 'new');
  for (const name of ['.git', 'node_modules']) {
    await mkdir(join(s.workspace, 'skills/counterfact', name));
    await writeFile(join(s.workspace, 'skills/counterfact', name, 'ignored'), 'ignored');
  }
  await symlink(join(s.workspace, 'b.md'), join(s.workspace, 'skills/counterfact/link.md'));
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  assert.deepEqual(JSON.parse(await readFile(join(s.deps.tempDir, 'counterfact-proposal-0.json'), 'utf8')), {
    agentName: 'A', files: [
      { path: 'skills/counterfact/SKILL.md', role: 'other', source: 'folder' },
      { path: 'skills/counterfact/new.md', role: 'other', source: 'folder' },
    ],
  });
  assert.match(s.gh.comments[0].body, /Approval is missing/);
});

test('an oversized folder fails before resolving or running the CLI', async () => {
  const s = await setup({ mode: 'daily', config: folderConfig });
  for (let i = 0; i < 200; i++) await writeFile(join(s.workspace, `skills/counterfact/${i}.md`), 'prompt');
  s.deps.cli.resolve = [process.execPath, '-e', ''];
  assert.equal(await run(s.deps), 1);
  assert.equal(s.calls.length, 0);
  assert.deepEqual(s.annotations, [{ kind: 'error', message: 'Agent "A" in counterfact.yml expands to more than 200 files. List fewer files or a smaller folder.' }]);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: unrelated folder files are reported without failing the job`, async () => {
  const s = await setup({ mode, config: folderConfig });
  const output = await fixture(mode === 'daily' ? 'daily-recorded-clean' : 'pr-no-baseline');
  Object.assign(output.stdout, { findings: [], analyzedFiles: [], omittedFiles: [
    { path: 'skills/counterfact/SKILL.md', reason: 'not-part-of-agent' },
  ] });
  const outputPath = join(s.deps.tempDir, 'unrelated.json');
  await writeFile(outputPath, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = outputPath;
  if (mode === 'daily') s.gh.issues.push({ ...await oldIssue(), state: 'open' });
  assert.equal(await run(s.deps), 0);
  const body = mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body;
  assert.match(body, /This agent has no files to check\./);
  assert.match(body, /`skills\/counterfact\/SKILL.md`: not part of this agent/);
});

test('unrelated folder files are reported alongside analyzed named files', async () => {
  const config = JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'b.md', role: 'prompt' }, { path: 'skills/counterfact' }] }] });
  const s = await setup({ config });
  const output = await fixture('pr-no-baseline');
  Object.assign(output.stdout, { analyzedFiles: ['b.md'], omittedFiles: [{ path: 'skills/counterfact/SKILL.md', reason: 'not-part-of-agent' }] });
  const outputPath = join(s.deps.tempDir, 'named-only.json');
  await writeFile(outputPath, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = outputPath;
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /Files analyzed \(1\)/);
  assert.match(s.gh.comments[0].body, /`b.md`/);
  assert.match(s.gh.comments[0].body, /`skills\/counterfact\/SKILL.md`: not part of this agent/);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: an empty listed folder reports no files without invoking the CLI`, async () => {
  const config = JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'empty' }] }] });
  const s = await setup({ mode, config, github: { pullFiles: ['empty/deleted.md'] } });
  await mkdir(join(s.workspace, 'empty'));
  if (mode === 'daily') s.gh.issues.push({ ...await oldIssue(), state: 'open' });
  s.deps.cli.resolve = [process.execPath, '-e', ''];
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 0);
  const body = mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body;
  assert.match(body, /This agent has no files to check\./);
  assert.ok(s.annotations.some(a => a.kind === 'notice' && a.message === 'A has no files to check.'));
});

test('a new empty-agent status updates a PR reply despite a repeated refusal for another agent', async () => {
  const config = JSON.stringify({ version: 1, agents: [
    { name: 'A', files: [{ path: 'empty' }] }, { name: 'B', files: [{ path: 'b.md', role: 'prompt' }] },
  ] });
  const s = await setup({ config, fixtures: ['out-of-runs'], github: { pullFiles: ['empty/active.md', 'b.md'] } });
  await mkdir(join(s.workspace, 'empty'));
  await writeFile(join(s.workspace, 'empty/active.md'), 'prompt');
  assert.equal(await run(s.deps), 0);
  const { rm } = await import('node:fs/promises');
  await rm(join(s.workspace, 'empty/active.md'));
  s.deps.target.headSha = 'def567890123';
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, 2);
  assert.match(s.gh.comments[0].body, /### A\n\nThis agent has no files to check\.\n\n### B\n\nThis check didn't run:/);
});

test('a rejected token on a requested check says why in the comment instead of leaving it empty', async () => {
  const s = await setup({ fixtures: ['input-empty-token'] });
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.comments.length, 1);
  const body = s.gh.comments[0].body;
  assert.match(body, /### A\n\nThe check for A did not run because the CLI reported an error\.\n\nCOUNTERFACT\\_TOKEN is malformed\. Set it to a valid token without spaces or line breaks\./);
  assert.match(s.annotations[0].message, /COUNTERFACT_TOKEN is malformed/);
});

test('a daily-limit refusal on the daily check opens no issue, while a monthly one does', async () => {
  const daily = await setup({ mode: 'daily' });
  await setRefusal(daily, { code: 'daily_run_limit', message: "This account has used today's run, and the Free plan includes 1 run a day.", resetsAt: '2026-12-19T08:00:00Z' });
  assert.equal(await run(daily.deps), 0);
  assert.equal(issueWrites(daily.gh).length, 0);
  assert.equal(daily.gh.issues.length, 0);
  const monthly = await setup({ mode: 'daily' });
  await setRefusal(monthly);
  assert.equal(await run(monthly.deps), 0);
  assert.equal(monthly.gh.issues.length, 1);
});

test('a requested check whose finished result cannot be read says so instead of calling Counterfact unavailable', async () => {
  const s = await setup({ fixtures: ['done-without-ci'] });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  const body = s.gh.comments[0].body;
  assert.match(body, /### A\n\nCounterfact analyzed this agent, but the Action could not read the result\. The workflow run's log links to the full results\./);
  assert.doesNotMatch(body, /CLI reported a service error/);
  assert.match(s.annotations[0].message, /^Counterfact analyzed A, but the Action could not read the result \(ci\)/);
});

test('a request that checks nothing keeps the last results in the reply and says why it did not run', async () => {
  const cases = [
    { name: 'first refusal in a period', prepare: s => setRefusal(s, { code: 'daily_run_limit', message: "This account has used today's run, and the Free plan includes 1 run a day.", resetsAt: '2026-12-19T08:00:00Z' }), reason: /This check didn't run: this account has used today's run, and the Free plan includes 1 run a day\./, exit: 0 },
    { name: 'outage', prepare: async s => { s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['service-unreachable'])).env.CF_FAKE_CLI_FIXTURES; }, reason: /CLI reported a service error/, exit: 0 },
    { name: 'rejected token', prepare: async s => { s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['input-empty-token'])).env.CF_FAKE_CLI_FIXTURES; }, reason: /COUNTERFACT\\_TOKEN is malformed\./, exit: 1 },
  ];
  for (const c of cases) {
    const s = await setup();
    assert.equal(await run(s.deps), 0, c.name);
    const checked = s.gh.comments[0].body;
    assert.match(checked, /Approval is missing/, c.name);
    s.deps.target.headSha = 'def567890123';
    await c.prepare(s);
    assert.equal(await run(s.deps), c.exit, c.name);
    assert.equal(s.gh.comments.length, 1, c.name);
    const body = s.gh.comments[0].body;
    assert.match(body, c.reason, c.name);
    assert.equal(body.split(discussionsHelp).length - 1, c.name === 'first refusal in a period' ? 0 : 1, c.name);
    assert.match(body, /The findings below are from the last check that ran\./, c.name);
    assert.match(body, /Counterfact checked commit `abc1234`\./, c.name);
    assert.match(body, /Approval is missing/, c.name);
    assert.ok(body.indexOf('The findings below') < body.indexOf('Counterfact checked commit'), c.name);
    // A later successful check replaces the notice and the old results.
    s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['pr-no-new'])).env.CF_FAKE_CLI_FIXTURES;
    assert.equal(await run(s.deps), 0, c.name);
    const after = s.gh.comments[0].body;
    assert.doesNotMatch(after, /The findings below are from the last check that ran|didn't run|was unavailable|could not check/, c.name);
    assert.match(after, /Counterfact checked commit `def5678`\./, c.name);
    assert.ok(!after.includes(discussionsHelp), c.name);
  }
});

test('a second unchecked request replaces the earlier notice instead of stacking it', async () => {
  const s = await setup();
  assert.equal(await run(s.deps), 0);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['service-unreachable'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['input-empty-token'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 1);
  const body = s.gh.comments[0].body;
  assert.equal((body.match(/The findings below are from the last check that ran/g) ?? []).length, 1);
  assert.doesNotMatch(body, /CLI reported a service error/);
  assert.match(body, /The check for A did not run because the CLI reported an error/);
  assert.match(body, /Approval is missing/);
});

test('without earlier results an unchecked request keeps its current reply', async () => {
  const s = await setup({ fixtures: ['service-unreachable'] });
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /CLI reported a service error/);
  assert.doesNotMatch(s.gh.comments[0].body, /last check that ran/);
});

test('a requested check with a counterfact.yml problem says so in the reply', async () => {
  const bad = await setup({ config: 'version: 1\nagents:\n  - name: "A"\n    files: [\n' });
  assert.equal(await run(bad.deps), 1);
  assert.equal(bad.gh.comments.length, 1);
  assert.match(bad.gh.comments[0].body, /^<!-- counterfact-action -->\n\n## Counterfact\n\nThis check did not run because counterfact.yml needs a correction\.\n\ncounterfact\.yml could not be read as YAML: /);
  assert.match(bad.annotations[0].message, /^counterfact\.yml could not be read as YAML/);
  const missing = await setup({ config: JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: 'prompt' }, { path: 'gone.md', role: 'prompt' }] }] }) });
  assert.equal(await run(missing.deps), 1);
  assert.match(missing.gh.comments[0].body, /Agent "A" lists gone\.md, but that file does not exist in this commit\. Update counterfact\.yml to match the agent's files\./);
  const daily = await setup({ mode: 'daily', config: 'version: 2\nagents: []\n' });
  assert.equal(await run(daily.deps), 1);
  assert.equal(daily.gh.comments.length, 0);
});

test('a counterfact.yml problem keeps earlier results in the reply and says why above them', async () => {
  const s = await setup();
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
  await writeFile(join(s.workspace, 'counterfact.yml'), 'version: 1\nagents:\n  - name: "A"\n    files: [\n');
  assert.equal(await run(s.deps), 1);
  const body = s.gh.comments[0].body;
  assert.match(body, /counterfact\.yml could not be read as YAML: /);
  assert.match(body, /The findings below are from the last check that ran\./);
  assert.match(body, /Approval is missing/);
  assert.ok(body.indexOf('This check did not run') < body.indexOf('Counterfact checked commit'));
});
test('a CLI that cannot start records the spawn code and exit code in a plain log line',async()=>{const s=await setup({fixtures:['service-unreachable']});s.deps.cli.spawn=()=>{throw Object.assign(new Error('spawn npx ENOENT /secret'),{code:'ENOENT'});};assert.equal(await run(s.deps),0);assert.ok(s.logs.length>0);assert.ok(s.logs.filter(line=>line.startsWith('Counterfact failure detail:')).every(line=>line==='Counterfact failure detail: step=analysis code=ENOENT'));assert.equal(s.calls.length,0);assert.ok(!s.logs.some(line=>line.startsWith('Counterfact is at capacity,')));});
test('a failed comment records the GitHub status without its message',async()=>{const s=await setup();s.gh.createIssueComment=async()=>{throw new GitHubError(422,'Validation Failed cf_secret');};assert.equal(await run(s.deps),0);assert.match(s.logs.at(-1),/^Counterfact failure detail: step=comment name=GitHubError status=422 at=[a-z]+\.mjs:\d+$/);assert.doesNotMatch(s.logs.join('\n'),/cf_secret|Validation/);});

// CI-40: the job annotation names the plan link once, in plain text.
test('a refusal annotation names the plan link once', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-run-limit'] });
  assert.equal(await run(s.deps), 0);
  const warning = s.annotations.find(a => a.message.startsWith('Counterfact did not check A:'));
  assert.equal(warning.message, "Counterfact did not check A: this account has used today's run, and the Free plan includes 1 run a day. Runs are available again on January 1 at 12:00 AM Pacific. Choose a plan: https://app.counterfactlabs.example/plan");
});

function enableDispatch(s, inputs = {}) {
  s.deps.env.GITHUB_WORKFLOW_REF = 'owner/repo/.github/workflows/counterfact.yml@refs/heads/main';
  s.deps.env.GITHUB_EVENT_NAME = 'workflow_dispatch';
  s.deps.random = () => 0.5;
  return writeFile(s.deps.env.GITHUB_EVENT_PATH, JSON.stringify({ repository: { default_branch: 'main' }, inputs }));
}
for (const fixture of ['run-capacity', 'free-cap-reached']) test(`${fixture}: waits past five minutes then dispatches once and posts one capacity reply`, async () => {
  const s = await setup({ fixtures: [fixture], agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  await enableDispatch(s);
  const summaries = []; s.deps.env.GITHUB_STEP_SUMMARY = '/summary'; s.deps.appendFile = async (_path, text) => summaries.push(text);
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0);
  assert.equal(dispatches.length, 1); assert.ok(s.sleeps.reduce((a, b) => a + b, 0) > 300000);
  assert.ok(s.deps.now() < Date.parse('2026-12-18T20:25:00Z'));
  assert.equal(s.gh.comments.length, 1); assert.equal(commentWrites(s.gh).length, 1);
  const message = 'Counterfact is still at capacity. A new run of this check will start automatically in 15 minutes.';
  assert.ok(s.gh.comments[0].body.includes(message)); assert.doesNotMatch(s.gh.comments[0].body, /tomorrow|Try again|was unavailable/);
  assert.ok(s.logs.some(line => line === 'Counterfact is at capacity, so this check is waiting and will start automatically. Next try in 15 seconds.'));
  assert.ok(summaries.some(line => line.includes('Next try in 15 seconds.')));
  assert.ok(summaries.some(line => line.includes(message)));
});
for (const status of [429, 503]) test(`sign-in ${status} waits with Retry-After and then runs automatically`, async () => {
  const s = await oidcSetup({}, { status: 'connected', token: oidcCredential }); await enableDispatch(s);
  let tries = 0;
  s.deps.fetch = async url => {
    if (url.startsWith('https://pipelines.example.test/')) return Response.json({ value: 'jwt' });
    if (++tries === 1) return new Response(status === 429 ? 'Cloud Run capacity' : JSON.stringify({ code: 'unavailable' }), { status, headers: { 'Retry-After': '41' } });
    return Response.json({ status: 'connected', token: oidcCredential });
  };
  assert.equal(await run(s.deps), 0); assert.equal(tries, 2); assert.deepEqual(s.sleeps, [41000]); assert.equal(s.calls.length, 1);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
});
test('persistent sign-in capacity dispatches and reports without starting the CLI', async () => {
  const s = await oidcSetup({}, {}); await enableDispatch(s);
  s.deps.fetch = async url => url.startsWith('https://pipelines.example.test/') ? Response.json({ value: 'jwt' }) : Response.json({ code: 'unavailable' }, { status: 503 });
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 0); assert.equal(dispatches.length, 1);
  assert.match(s.gh.comments[0].body, /A new run of this check will start automatically in 15 minutes/);
});
for (const mode of ['daily', 'pull_request']) for (const status of [429, 503]) for (const timeoutAt of ['GitHub', 'Counterfact']) test(`${mode}: sign-in ${status} followed by a budget-ending ${timeoutAt} timeout dispatches another retry`, async t => {
  const s = await oidcSetup({ mode }, {});
  await enableDispatch(s, { 'pull-request': mode === 'daily' ? '' : '7', 'capacity-attempt': '1', 'not-before': '2026-12-18T20:00:00Z', ...(mode === 'pull_request' ? { 'capacity-request': '1000:abc123456789' } : {}) });
  if (mode === 'pull_request') s.gh.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  let time = s.deps.now(), refused = false, requestTimeout;
  s.deps.now = () => time;
  s.deps.sleep = async n => { time += n; s.sleeps.push(n); };
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', milliseconds => { requestTimeout = milliseconds; return timeout(milliseconds); });
  s.deps.fetch = async url => {
    const github = url.startsWith('https://pipelines.example.test/');
    if (refused && github === (timeoutAt === 'GitHub')) {
      assert.equal(requestTimeout, 5000);
      time += requestTimeout;
      throw new DOMException('timed out', 'TimeoutError');
    }
    if (github) return Response.json({ value: 'jwt' });
    refused = true;
    time += 1_430_000;
    return Response.json({ code: 'unavailable' }, { status, headers: { 'Retry-After': '5' } });
  };
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  s.deps.cli.resolve = ['npm', 'install'];
  assert.equal(await run(s.deps), 0);
  assert.equal(dispatches.length, 1);
  assert.equal(dispatches[0][2]['pull-request'], mode === 'daily' ? '' : '7');
  assert.equal(dispatches[0][2]['capacity-attempt'], '2');
  assert.equal(dispatches[0][2]['not-before'], '2026-12-18T20:39:00.000Z');
  assert.equal(s.calls.length, 0);
  assert.deepEqual(s.sleeps, [5000]);
  assert.equal(s.deps.now(), Date.parse('2026-12-18T20:24:00Z'));
  const entries = mode === 'daily' ? s.gh.issues : s.gh.comments;
  assert.equal(entries.length, 1);
  assert.match(entries[0].body, /A new run of this check will start automatically in 15 minutes/);
  assert.doesNotMatch(entries[0].body, /could not sign in|No further retry is scheduled/);
  assert.ok(s.summary.some(text => text.includes('A new run of this check will start automatically in 15 minutes')));
  if (mode === 'pull_request') {
    assert.equal(dispatches[0][2]['capacity-request'], '1000:abc123456789');
    assert.match(entries[0].body, /Earlier findings stay visible/);
    assert.equal(commentWrites(s.gh).length, 1);
  }
});
for (const mode of ['daily', 'pull_request']) for (const priorCapacity of [false, true]) test(`${mode}: sign-in timeout stays a failure with ${priorCapacity ? 'capacity before the budget ends' : 'no earlier capacity at the budget end'}`, async () => {
  const s = await oidcSetup({ mode }, {});
  await enableDispatch(s, { 'pull-request': mode === 'daily' ? '' : '7', 'capacity-attempt': '1', 'not-before': '2026-12-18T20:00:00Z', ...(mode === 'pull_request' ? { 'capacity-request': '1000:abc123456789' } : {}) });
  if (mode === 'pull_request') s.gh.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  let time = s.deps.now(), tries = 0;
  s.deps.now = () => time;
  s.deps.sleep = async n => { time += n; s.sleeps.push(n); };
  s.deps.fetch = async url => {
    if (url.startsWith('https://pipelines.example.test/')) return Response.json({ value: 'jwt' });
    if (priorCapacity && tries++ === 0) return Response.json({}, { status: 503, headers: { 'Retry-After': '5' } });
    time = Date.parse(priorCapacity ? '2026-12-18T20:23:59.999Z' : '2026-12-18T20:24:00Z');
    throw new DOMException('timed out', 'TimeoutError');
  };
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0);
  assert.deepEqual(dispatches, []);
  assert.equal(s.calls.length, 0);
  assert.ok(s.annotations.some(entry => entry.kind === 'warning' && entry.message.includes('could not sign in')));
  if (mode === 'pull_request') {
    assert.match(s.gh.comments[0].body, /could not sign in.*No further retry is scheduled for this request/);
    assert.doesNotMatch(s.gh.comments[0].body, /will start automatically|capacity-request:/);
  } else assert.equal(s.gh.issues.length, 1);
});
test('known reset beyond this job skips waits, and later retries edit the one reply while keeping findings', async () => {
  const s = await setup(); await enableDispatch(s); assert.equal(await run(s.deps), 0);
  const output = await fixture('run-capacity'); output.stdout.error.resetsAt = '2026-12-18T22:00:00Z';
  const file = join(s.deps.tempDir, 'capacity.json'); await writeFile(file, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  for (let i = 0; i < 2; i++) assert.equal(await run(s.deps), 0);
  assert.deepEqual(s.sleeps, []); assert.equal(dispatches.length, 2); assert.equal(s.gh.comments.length, 1);
  assert.match(s.gh.comments[0].body, /automatically in 120 minutes/); assert.match(s.gh.comments[0].body, /Approval is missing/);
  assert.equal((s.gh.comments[0].body.match(/Counterfact is still at capacity/g) ?? []).length, 1);
});
test('403 dispatch fallback is posted in the same PR comment', async () => {
  const s = await setup({ fixtures: ['run-capacity'] }); await enableDispatch(s);
  s.gh.dispatchWorkflow = async () => { throw new GitHubError(403, 'denied'); };
  assert.equal(await run(s.deps), 0);
  assert.ok(s.gh.comments[0].body.includes("Counterfact is still at capacity. To retry this pull request check, add `actions: write` to the workflow's permissions and comment `/counterfact` again."));
});
test('a daily capacity check keeps an unchanged retry notice in the one issue', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['run-capacity'] }); await enableDispatch(s);
  s.gh.dispatchWorkflow = async () => {};
  assert.equal(await run(s.deps), 0); assert.equal(s.gh.issues.length, 1);
  assert.match(s.gh.issues[0].body, /new run of this check will start automatically/);
  assert.equal(await run(s.deps), 0); assert.equal(s.gh.issues.length, 1);
  assert.equal(issueWrites(s.gh).length, 1);
});

for (const partial of [false, true]) test(`capacity preserves reopening of an issue the Action closed, partial results: ${partial}`, async () => {
  const previous = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) + '\n<!-- counterfact-action:closed-clean -->' };
  const s = await setup({ mode: 'daily', agents: partial ? 2 : 1, fixtures: partial ? ['daily-recorded', 'run-capacity'] : ['run-capacity'], github: { issues: [previous] } });
  await enableDispatch(s); s.gh.dispatchWorkflow = async () => {};
  assert.equal(await run(s.deps), 0);
  if (partial) assert.equal(s.gh.issues[0].state, 'open');
  else {
    assert.equal(s.gh.issues[0].state, 'closed');
    assert.ok(s.gh.issues[0].body.endsWith('<!-- counterfact-action:closed-clean -->'));
    s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
    assert.equal(await run(s.deps), 0); assert.equal(s.gh.issues[0].state, 'open');
  }
  assert.match(s.gh.issues[0].body, /Approval is missing/);
});

for (const legacy of [false, true]) test(`partial capacity keeps previous findings for the blocked PR agent, legacy notices: ${legacy}`, async () => {
  const s = await setup({ agents: 2, github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  await enableDispatch(s); if (legacy) s.deps.env.CF_ACTION_RUNOUT_ONCE = 'false';
  const previous = await fixture('pr-new-and-fixed'); previous.stdout.findings[0].title = 'B previous finding';
  const file = join(s.deps.tempDir, 'previous-b.json'); await writeFile(file, JSON.stringify(previous));
  s.deps.env.CF_FAKE_CLI_FIXTURES += ',' + file;
  assert.equal(await run(s.deps), 0); assert.match(s.gh.comments[0].body, /B previous finding/);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['pr-no-new', 'run-capacity'])).env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0'); s.gh.dispatchWorkflow = async () => {};
  assert.equal(await run(s.deps), 0); assert.equal(s.gh.comments.length, 1);
  assert.match(s.gh.comments[0].body, /B previous finding/); assert.match(s.gh.comments[0].body, /No new problems found/);
  assert.equal((s.gh.comments[0].body.match(/Counterfact is still at capacity/g) ?? []).length, 1);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['run-capacity'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0); assert.equal(s.gh.comments.length, 1); assert.match(s.gh.comments[0].body, /B previous finding/);
});

for (const mode of ['pull_request', 'daily']) test(`${mode}: capacity recovers and publishes the existing successful result`, async () => {
  const s = await setup({ mode, fixtures: ['run-capacity', mode === 'daily' ? 'daily-recorded' : 'pr-new-and-fixed'] }); await enableDispatch(s);
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 2); assert.deepEqual(s.sleeps, [15000]); assert.deepEqual(dispatches, []);
  const body = mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body;
  assert.match(body, /Approval is missing/); assert.doesNotMatch(body, /Counterfact is still at capacity/);
});
test('the pinned CLI per-token Retry-After wording determines the next attempt', async () => {
  const s = await setup({ fixtures: ['rate-limited', 'pr-no-new'] }); await enableDispatch(s);
  assert.equal(await run(s.deps), 0); assert.deepEqual(s.sleeps, [42000]); assert.match(s.gh.comments[0].body, /No new problems found/);
});
test('legacy global free cap waits and recovers while the account spend refusal still fails', async () => {
  const capacity = await setup({ fixtures: ['free-cap-reached', 'pr-no-new'] }); await enableDispatch(capacity);
  assert.equal(await run(capacity.deps), 0); assert.deepEqual(capacity.sleeps, [15000]);
  const account = await setup({ fixtures: ['org-spend-limit'] }); await enableDispatch(account);
  assert.equal(await run(account.deps), 1); assert.deepEqual(account.sleeps, []); assert.equal(account.calls.length, 1);
  assert.match(account.gh.comments[0].body, /account spending limit was reached/);
});
test('sign-in and CLI capacity waits consume the same budget', async () => {
  const s = await oidcSetup({ fixtures: ['run-capacity'] }, {}); await enableDispatch(s);
  let tries = 0; const dispatches = [];
  s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  s.deps.fetch = async url => {
    if (url.startsWith('https://pipelines.example.test/')) return Response.json({ value: 'jwt' });
    return ++tries <= 4 ? Response.json({ code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '300' } }) : Response.json({ status: 'connected', token: oidcCredential });
  };
  assert.equal(await run(s.deps), 0); assert.equal(tries, 5); assert.equal(dispatches.length, 1);
  const total = s.sleeps.reduce((a, b) => a + b, 0);
  assert.ok(total > 1200000 && total < 1440000); assert.equal(s.calls.length, 5);
});
test('the last permitted retry reports the chain cap without another dispatch', async () => {
  const s = await setup({ fixtures: ['run-capacity'] }); await enableDispatch(s, { 'capacity-attempt': '8' });
  const output = await fixture('run-capacity'); output.stdout.error.resetsAt = '2026-12-18T22:00:00Z';
  const file = join(s.deps.tempDir, 'last-capacity.json'); await writeFile(file, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.deepEqual(dispatches, []); assert.deepEqual(s.sleeps, []);
  assert.match(s.gh.comments[0].body, /limit of 8 automatic retries/);
});
test('a capacity retry killed by its remaining budget never dispatches an ambiguous analysis', async t => {
  const s = await setup(); await enableDispatch(s);
  const output = await fixture('run-capacity'); output.stdout.error.retryAfterSeconds = 5;
  const file = join(s.deps.tempDir, 'near-deadline.json'); await writeFile(file, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  let clock = Date.parse('2026-12-18T20:00:00Z'); s.deps.now = () => clock;
  s.deps.sleep = async n => { clock += n; s.sleeps.push(n); };
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => timeout(fn, [5000, 10000].includes(ms) ? 1 : ms, ...args));
  s.deps.cli.spawn = (...args) => {
    if (s.calls.length === 0) clock += 1430000;
    else { args[2].env.CF_FAKE_CLI_HANG = '1'; clock += 5000; }
    s.calls.push(args); return spawn(...args);
  };
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 2); assert.equal(dispatches.length, 0);
  assert.deepEqual(s.sleeps, [5000]); assert.doesNotMatch(s.gh.comments[0].body, /A new run of this check will start automatically/);
});

for (const mode of ['pull_request', 'daily']) test(`${mode}: a timeout never dispatches another analysis`, async t => {
  const s = await setup({ mode }); await enableDispatch(s);
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => timeout(fn, ms >= 5000 ? 1 : ms, ...args));
  s.deps.cli.spawn = (...args) => { args[2].env.CF_FAKE_CLI_HANG = '1'; s.calls.push(args); return spawn(...args); };
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 1); assert.deepEqual(s.sleeps, []); assert.deepEqual(dispatches, []);
  assert.doesNotMatch(JSON.stringify([s.annotations, s.gh.comments, s.gh.issues]), /at capacity/);
  assert.match(s.logs.join('\n'), /timed_out/);
});
for (const mode of ['pull_request', 'daily']) test(`${mode}: partial success never dispatches successful agents again`, async () => {
  const s = await setup({ mode, agents: 2, fixtures: [mode === 'daily' ? 'daily-recorded' : 'pr-no-new', 'run-capacity'], github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  await enableDispatch(s); const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.deepEqual(dispatches, []);
  const body = mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body;
  assert.match(body, /automatic retries have stopped/i); assert.doesNotMatch(body, /A new run of this check will start/);
});
test('late sign-in recovery defers before npm instead of failing installation', async () => {
  const s = await oidcSetup({}, {}); await enableDispatch(s);
  let time = Date.parse('2026-12-18T20:00:00Z'); s.deps.now = () => time;
  s.deps.sleep = async n => { time += n; s.sleeps.push(n); };
  let tries = 0;
  s.deps.fetch = async url => {
    if (url.startsWith('https://pipelines.example.test/')) return Response.json({ value: 'jwt' });
    if (++tries === 1) return Response.json({}, { status: 503 });
    time = Date.parse('2026-12-18T20:24:00Z');
    return Response.json({ status: 'connected', token: oidcCredential });
  };
  s.deps.cli.resolve = ['npm', 'install'];
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 0); assert.equal(dispatches.length, 1);
  assert.doesNotMatch(JSON.stringify(s.annotations), /could not be installed/);
});
for (const existingConnect of [false, true]) test(`capacity-only issue dismissal does not hide the first findings, previous connect notice: ${existingConnect}`, async () => {
  const s = await setup({ mode: 'daily', fixtures: ['run-capacity'] }); await enableDispatch(s);
  if (existingConnect) {
    const { publishConnectIssue } = await import('../src/issue.mjs');
    await publishConnectIssue(s.gh, 'https://console.example/connect');
  }
  s.gh.dispatchWorkflow = async () => {};
  assert.equal(await run(s.deps), 0); const issue = s.gh.issues[0]; issue.state = 'closed';
  assert.equal(await run(s.deps), 0); assert.equal(issue.state, 'closed');
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0); assert.equal(issue.state, 'open'); assert.match(issue.body, /\*\*Findings\*\*/);
});
test('capacity off switch restores five-minute service retry and the old reply', async () => {
  const s = await setup({ fixtures: ['service-unavailable'] }); await enableDispatch(s);
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false'; const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 5); assert.deepEqual(s.sleeps, [15000,30000,60000,120000]); assert.deepEqual(dispatches, []);
  assert.match(s.gh.comments[0].body, /CLI reported a service error/); assert.doesNotMatch(s.logs.join('\n'), /at capacity/);
});
test('capacity failure logs retain sanitized code, reason and stderr on each attempt', async () => {
  const s = await setup({ fixtures: ['run-capacity', 'pr-no-new'] }); await enableDispatch(s);
  const output = await fixture('run-capacity'); output.stdout.error.message = 'capacity cf_secret_action'; output.stderr = 'server refused cf_secret_action';
  const file = join(s.deps.tempDir, 'diagnostic.json'); await writeFile(file, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = file + ',' + (await fakeOptions(['pr-no-new'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.match(s.logs.join('\n'), /run_capacity_used/); assert.match(s.logs.join('\n'), /capacity \[redacted\]/); assert.match(s.logs.join('\n'), /server refused \[redacted\]/);
  assert.doesNotMatch(s.logs.join('\n'), /cf_secret_action/);
});

for (const oncePerPeriod of ['true', 'false']) test(`a dispatched PR retry marks its own promise and clears it after recovery, once-per-period: ${oncePerPeriod}`, async () => {
  const s = await setup({ fixtures: ['pr-new-and-fixed'] });
  s.deps.env.CF_ACTION_RUNOUT_ONCE = oncePerPeriod;
  assert.equal(await run(s.deps), 0);
  await enableDispatch(s);
  s.deps.env.GITHUB_RUN_ID = '1000';
  s.gh.getWorkflowRun = async () => ({ title: 'Counterfact workflow_dispatch 7 manual', attempt: 1 });
  s.gh.dispatchWorkflow = async () => {};
  const output = await fixture('run-capacity');
  output.stdout.error.resetsAt = '2026-12-18T22:00:00Z';
  const path = join(s.deps.tempDir, 'deferred.json');
  await writeFile(path, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES = path;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments.length, 1);
  assert.match(s.gh.comments[0].body, /<!-- counterfact-action:capacity-request:1000:abc123456789 -->/);
  assert.match(s.gh.comments[0].body, /will start automatically/);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['pr-no-new'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments.length, 1);
  assert.doesNotMatch(s.gh.comments[0].body, /capacity-request:|will start automatically/);
  assert.match(s.gh.comments[0].body, /No new problems found/);
});

for (const name of ['service-unavailable', 'service-unreachable']) test(`${name}: an ambiguous service failure retries locally without dispatching`, async () => {
  const s = await setup({ fixtures: [name] }); await enableDispatch(s);
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0); assert.equal(s.calls.length, 5); assert.deepEqual(dispatches, []); assert.deepEqual(s.sleeps, [15000,30000,60000,120000]);
  assert.doesNotMatch(JSON.stringify([s.annotations, s.logs, s.gh.comments]), /at capacity/);
  assert.match(s.logs.join('\n'), /console_un/);
});

test('a generic exit-3 outage can recover within the former retry budget', async () => {
  const s = await setup({ fixtures: ['service-unavailable', 'service-unreachable', 'pr-no-new'] });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 3);
  assert.deepEqual(s.sleeps, [15000, 30000]);
  assert.match(s.gh.comments[0].body, /No new problems found/);
  assert.doesNotMatch(s.gh.comments[0].body, /was unavailable|at capacity/);
});

test('explicit capacity after a generic service failure cannot redispatch a possibly started analysis', async () => {
  const s = await setup({ fixtures: ['service-unavailable'] });
  await enableDispatch(s);
  const output = await fixture('run-capacity');
  output.stdout.error.resetsAt = '2026-12-18T22:00:00Z';
  const path = join(s.deps.tempDir, 'capacity-after-outage.json');
  await writeFile(path, JSON.stringify(output));
  s.deps.env.CF_FAKE_CLI_FIXTURES += ',' + path;
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0);
  assert.deepEqual(dispatches, []);
  assert.equal(s.calls.length, 2);
  assert.deepEqual(s.sleeps, [15000]);
  assert.match(s.gh.comments[0].body, /Automatic retries have stopped to avoid repeating an analysis/);
  assert.doesNotMatch(s.gh.comments[0].body, /new run of this check will start/);
});

for (const failure of ['spawn', 'no JSON', 'analysis id']) test(`capacity off switch restores five attempts for ${failure}`, async () => {
  const s = await setup({ fixtures: ['garbage'] });
  await enableDispatch(s);
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  if (failure === 'spawn') s.deps.cli.command = ['/does-not-exist'];
  if (failure === 'analysis id') {
    const output = await fixture('service-unavailable');
    output.stdout.checkId = 'already-started';
    const path = join(s.deps.tempDir, 'started-failure.json');
    await writeFile(path, JSON.stringify(output));
    s.deps.env.CF_FAKE_CLI_FIXTURES = path;
  }
  const dispatches = []; s.gh.dispatchWorkflow = async (...args) => dispatches.push(args);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 5);
  assert.deepEqual(s.sleeps, [15000, 30000, 60000, 120000]);
  assert.deepEqual(dispatches, []);
  assert.match(s.gh.comments[0].body, failure === 'spawn' ? /CLI could not start/ : failure === 'no JSON' ? /result of the check for A could not be read/ : /CLI reported a service error/);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: capacity off switch keeps free_cap_reached as an input failure`, async () => {
  const s = await setup({ mode, fixtures: ['free-cap-reached'] });
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  assert.equal(await run(s.deps), 1);
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.sleeps, []);
  assert.ok(s.annotations.some(a => a.kind === 'error' && a.message.includes("can't start new analyses today")));
});

test('capacity off switch allows analyses in the final minute and stops at 25 minutes', async () => {
  const config = JSON.stringify({ version: 1, agents: ['A', 'B', 'C'].map(name => ({ name, files: [{ path: 'b.md', role: 'prompt' }] })) });
  const s = await setup({ mode: 'daily', config, fixtures: ['daily-recorded'] });
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  let time = Date.parse('2026-12-18T20:00:00Z');
  s.deps.now = () => time;
  s.deps.cli.spawn = (...args) => {
    time += s.calls.length === 0 ? 24.5 * 60_000 : 30_000;
    s.calls.push(args); return spawn(...args);
  };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 2);
  assert.match(s.annotations.at(-1).message, /25-minute time limit, so C was not checked/);
});

test('capacity off switch retries a CLI timeout under the former budget', async t => {
  const s = await setup();
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  s.deps.env.CF_FAKE_CLI_HANG = '1';
  const realSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, milliseconds, ...args) =>
    realSetTimeout(callback, milliseconds === 900_000 || milliseconds === 10_000 ? 5 : milliseconds, ...args));
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 5);
  assert.deepEqual(s.sleeps, [15000, 30000, 60000, 120000]);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: capacity off switch restores exhausted time limit warnings for each unchecked agent`, async () => {
  const s = await setup({ mode, agents: 2, fixtures: ['service-unavailable'], github: { pullFiles: ['skills/counterfact/SKILL.md', 'b.md'] } });
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  let clock = Date.parse('2026-12-18T20:00:00Z'); s.deps.now = () => clock;
  s.deps.cli.spawn = (...args) => { s.calls.push(args); clock += 26 * 60_000; return spawn(...args); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.sleeps, []);
  assert.deepEqual(s.annotations, ['A', 'B'].map(name => ({ kind: 'warning', message: `Counterfact reached this check's 25-minute time limit, so ${name} was not checked. ` + discussionsHelp })));
  assert.equal(mode === 'daily' ? s.gh.issues.length : s.gh.comments.length, 1);
});

test('capacity off switch restores retry backoff that does not cross the overall analysis deadline', async () => {
  const config = JSON.stringify({ version: 1, agents: ['A', 'B', 'C'].map(name => ({ name, files: [{ path: 'b.md', role: 'prompt' }] })) });
  const s = await setup({ mode: 'daily', config, fixtures: ['daily-recorded', 'daily-recorded', 'service-unavailable'] });
  s.deps.env.CF_ACTION_CAPACITY_WAIT = 'false';
  const start = Date.parse('2026-12-18T20:00:00Z'); let clock = start;
  const advances = [900000, 598000, 1000]; s.deps.now = () => clock;
  s.deps.cli.spawn = (...args) => { clock += advances[s.calls.length] ?? 0; s.calls.push(args); return spawn(...args); };
  s.deps.sleep = async n => { s.sleeps.push(n); clock += n; };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 3);
  assert.deepEqual(s.sleeps, [1000]);
  assert.equal(clock - start, 25 * 60_000);
  assert.deepEqual(s.annotations.at(-1), { kind: 'warning', message: "Counterfact reached this check's 25-minute time limit, so C was not checked. " + discussionsHelp });
});

for (const failure of ['sign-in 500', 'sign-in timeout', 'id-token permission', 'CLI install', 'file listing']) test(`a PR retry clears its promise after ${failure}`, async () => {
  const s = await oidcSetup({}, { status: 'connected', token: oidcCredential });
  await enableDispatch(s, { 'pull-request': '7', 'capacity-attempt': '1', 'not-before': '2026-12-18T20:00:00Z', 'capacity-request': '1000:abc123456789' });
  s.gh.comments.push({ id: 7, userType: 'Bot', body: waitingComment('1000:abc123456789') });
  if (failure === 'sign-in 500') s.deps.fetch = async url => url.startsWith('https://pipelines.example.test/') ? Response.json({ value: 'jwt' }) : new Response('offline', { status: 500 });
  if (failure === 'sign-in timeout') s.deps.fetch = async () => { throw new DOMException('timed out', 'TimeoutError'); };
  if (failure === 'id-token permission') delete s.deps.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (failure === 'CLI install') s.deps.cli.resolve = [process.execPath, '-e', 'process.exit(1)'];
  if (failure === 'file listing') s.gh.listPullFiles = async () => { throw Error('offline'); };
  const status = await run(s.deps);
  assert.equal(status, ['CLI install', 'id-token permission'].includes(failure) ? 1 : 0);
  assert.equal(s.gh.comments.length, 1);
  const body = s.gh.comments[0].body;
  assert.doesNotMatch(body, /will start automatically|capacity-request:/);
  assert.match(body, /No further retry is scheduled for this request/);
  assert.match(body, failure.startsWith('sign-in') || failure === 'id-token permission' ? /could not sign in/ : failure === 'CLI install' ? /CLI could not be installed/ : /unexpected error/);
  assert.match(body, /Earlier findings stay visible/);
  assert.match(body, /The findings below are from the last check that ran/);
  assert.equal(s.calls.length, failure === 'CLI install' ? 3 : 0);
});

test('an early exit from an old retry cannot replace a newer request comment', async () => {
  const s = await setup();
  await enableDispatch(s, { 'capacity-attempt': '1', 'capacity-request': '1000:abc123456789' });
  const body = waitingComment('1200:abc123456789');
  s.gh.comments.push({ id: 7, userType: 'Bot', body });
  s.gh.listPullFiles = async () => { throw Error('offline'); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments[0].body, body);
});

for (const requestRun of ['1000', '1200', '1400']) test(`a new request failing sign-in only clears an older promise, origin ${requestRun}`, async () => {
  const s = await oidcSetup({}, {});
  await enableDispatch(s, { 'pull-request': '7' });
  s.deps.env.GITHUB_RUN_ID = '1200';
  const body = waitingComment(`${requestRun}:abc123456789`);
  s.gh.comments.push({ id: 7, userType: 'Bot', body });
  s.deps.fetch = async () => { throw new DOMException('timed out', 'TimeoutError'); };
  assert.equal(await run(s.deps), 0);
  if (requestRun === '1000') {
    assert.doesNotMatch(s.gh.comments[0].body, /will start automatically|capacity-request:/);
    assert.doesNotMatch(s.gh.comments[0].body, /A newer request replaced this automatic retry/);
    assert.match(s.gh.comments[0].body, /could not sign in/);
    assert.match(s.gh.comments[0].body, /Earlier findings stay visible/);
  } else assert.equal(s.gh.comments[0].body, body);
  assert.equal(s.calls.length, 0);
});

for (const enabled of ['true', 'false']) test(`CLI stderr is logged line by line with capacity waiting ${enabled}`, async () => {
  const s = await setup();
  s.deps.env.CF_ACTION_CAPACITY_WAIT = enabled;
  const output = await fixture('pr-no-new');
  output.stderr = 'first cf_secret_action\r\n::error::second line\nlast line\n';
  const path = join(s.deps.tempDir, 'multiline-stderr.json');
  await writeFile(path, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = path;
  assert.equal(await run(s.deps), 0);
  assert.ok(s.logs.includes('first [redacted]'));
  assert.ok(s.logs.includes('::error::second line'));
  assert.ok(s.logs.includes('last line'));
  assert.ok(s.logs.every(line => !/[\r\n]/.test(line)));
});

test('a repeated allowance refusal replaces an automatic retry promise while keeping previous findings', async () => {
  const s = await setup({ fixtures: ['out-of-runs'] });
  assert.equal(await run(s.deps), 0);
  const refusal = s.gh.comments[0].body.match(/<!-- counterfact-action:refusal:[A-Za-z0-9_-]+ -->/)[0];
  s.gh.comments[0].body = waitingComment('1000:abc123456789').replace('<!-- counterfact-action -->', '<!-- counterfact-action -->\n\n' + refusal);
  await enableDispatch(s, { 'pull-request': '7', 'capacity-attempt': '1', 'not-before': '2026-12-18T20:00:00Z', 'capacity-request': '1000:abc123456789' });
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments.length, 1);
  const body = s.gh.comments[0].body;
  assert.doesNotMatch(body, /will start automatically|capacity-request:/);
  assert.match(body, /This check didn't run: this account has used its 3 runs for this month/);
  assert.ok(body.includes(refusal));
  assert.match(body, /Earlier findings stay visible/);
  assert.match(body, /The findings below are from the last check that ran/);
  const writes = commentWrites(s.gh).length;
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, writes, 'ordinary same-period refusal suppression still applies');
});


const visible = body => body.replaceAll('\\', '').replaceAll('\u2060', '');
for (const mode of ['daily', 'pull_request']) test(`${mode}: a CLI input error posts its verbatim reason and diagnostics in the summary and report`, async () => {
  const s = await setup({ mode });
  const message = "Counterfact couldn't find an agent prompt in this folder. Add the prompt to counterfact.yml and try again.";
  const diagnostic = 'AGENTS.md: the file is classified as repository guidance [coding-guide]';
  const output = await fixture('remote-required');
  output.stdout.error.message = message; output.stderr = diagnostic;
  const file = join(s.deps.tempDir, 'no-prompt.json');
  await writeFile(file, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), 1);
  const body = mode === 'daily' ? s.gh.issues[0]?.body : s.gh.comments[0]?.body;
  for (const text of [body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.ok(text);
    assert.ok(visible(text).includes(message)); assert.ok(visible(text).includes(diagnostic));
    assert.match(text, /did not run because/);
  }
});
for (const mode of ['daily', 'pull_request']) for (const failure of ['configuration', 'sign-in', 'unexpected']) test(`${mode}: ${failure} errors reach the summary and user report`, async () => {
  const s = await setup({ mode, ...(failure === 'configuration' ? { config: 'version: 999' } : {}) });
  if (failure === 'sign-in') s.deps.env.CF_ACTION_TOKEN = '';
  if (failure === 'unexpected') s.deps.readFile = async () => { throw Error('The event file could not be read.'); };
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  await run(s.deps);
  const body = mode === 'daily' ? s.gh.issues[0]?.body : s.gh.comments[0]?.body;
  assert.ok(body); assert.match(body, /did not run|didn't run|check stopped|could not sign in/);
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, failure === 'configuration' ? /version: 1/ : failure === 'sign-in' ? /id-token: write/ : /event file could not be read/);
});

test('a temporary daily issue write failure retries publication without repeating analysis', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'] });
  const create = s.gh.createIssue; let attempts = 0;
  s.gh.createIssue = async (...args) => { if (++attempts < 3) throw new GitHubError(503, 'Temporary GitHub error.'); return create(...args); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1); assert.match(s.gh.issues[0].body, /Approval is missing/);
  assert.equal(s.calls.length, 1); assert.deepEqual(s.sleeps, [1000, 2000]);
});
for (const clean of [false, true]) test(`an unchanged run recovers recorded findings after all publication attempts fail, clean: ${clean}`, async () => {
  const reports = new Map();
  const resultStore = { save: async (report, branch) => reports.set(report.outcome.result.checkId, { ...structuredClone(report), branch }), load: async id => structuredClone(reports.get(id) ?? null) };
  const first = await setup({ mode: 'daily', fixtures: [clean ? 'daily-recorded-clean' : 'daily-recorded'], ...(clean ? { github: { issues: [{ ...await oldIssue(), state: 'open' }] } } : {}) });
  first.deps.resultStore = resultStore;
  first.deps.env.GITHUB_STEP_SUMMARY = join(first.deps.tempDir, 'summary.md');
  first.gh.createIssue = first.gh.updateIssue = async () => { throw new GitHubError(503, 'Temporary GitHub error.'); };
  assert.equal(await run(first.deps), 0);
  const second = await setup({ mode: 'daily', fixtures: ['daily-unchanged'], github: { issues: first.gh.issues } });
  second.deps.resultStore = resultStore;
  const unchanged = await fixture('daily-unchanged');
  unchanged.stdout.ci.baseline.checkId = (await fixture(clean ? 'daily-recorded-clean' : 'daily-recorded')).stdout.checkId;
  unchanged.stdout.ci.baseline.commit = first.deps.target.sha;
  const file = join(second.deps.tempDir, 'unchanged.json'); await writeFile(file, JSON.stringify(unchanged)); second.deps.env.CF_FAKE_CLI_FIXTURES = file;
  assert.equal(await run(second.deps), 0);
  assert.equal(second.calls.length, 1, 'only the unchanged CLI lookup runs');
  assert.equal(second.gh.issues.length, 1);
  assert.match(second.gh.issues[0].body, clean ? /No problems found/ : /Approval is missing/);
  if (clean) { assert.equal(second.gh.issues[0].state, 'closed'); assert.doesNotMatch(second.gh.issues[0].body, /Approval is missing/); }
  assert.match(await readFile(first.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), clean ? /No problems found/ : /Approval is missing/);
});
for (const method of ['branchHeadSha', 'compareFiles']) test(`${method} failure preserves completed findings and fail-on-new`, async () => {
  const s = await setup({ failOnNew: 'true' });
  s.gh[method] = async () => { throw new GitHubError(500, 'Temporary GitHub error.'); };
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.comments.length, 1);
  for (const text of [s.gh.comments[0].body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.match(text, /Approval is missing/);
    assert.match(text, /comparison with the default branch could not be made/);
    assert.doesNotMatch(text, /nothing was checked/);
  }
  assert.ok(s.annotations.some(a => a.message.includes('fail-on-new is true')));
});

test('running acknowledgements preserve findings and completion updates the same comment', async () => {
  const { acknowledgeComment } = await import('../src/comment.mjs');
  const s = await setup();
  assert.equal(await run(s.deps), 0);
  const id = s.gh.comments[0].id;
  await acknowledgeComment(s.gh, { ...s.deps.target, env: { GITHUB_RUN_ID: '1234', GITHUB_REPOSITORY: 'owner/repo' } });
  assert.equal(s.gh.comments.length, 1);
  assert.equal(s.gh.comments[0].id, id);
  assert.match(s.gh.comments[0].body, /is running/);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.comments.length, 1);
  assert.equal(s.gh.comments[0].id, id);
  assert.doesNotMatch(s.gh.comments[0].body, /is running|counterfact-action:running/);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: non-JSON CLI failures retain stdout and stderr in both reports`, async () => {
  const s = await setup({ mode });
  const file = join(s.deps.tempDir, 'non-json.json');
  await writeFile(file, JSON.stringify({ exitCode: 1, stdout: 'npx download failed', stderr: 'npm ERR! E404 package unavailable' }));
  s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  await run(s.deps);
  for (const text of [mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.ok(visible(text).includes('npx download failed'));
    assert.ok(visible(text).includes('npm ERR! E404 package unavailable'));
  }
});

for (const manuallyClosed of [false, true]) test(`daily failures respect who closed the issue: manual ${manuallyClosed}`, async () => {
  const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] });
  const s = await setup({ mode: 'daily', config: 'version: 999', github: { issues: [{ number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed', body: body + (manuallyClosed ? '' : '\n<!-- counterfact-action:closed-clean -->') }] } });
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.issues[0].state, manuallyClosed ? 'closed' : 'open');
  assert.match(s.gh.issues[0].body, /version: 1/);
});

test('an unexpected failure after a completed agent renders each section once', async () => {
  const a = await daily('A');
  const previousBody = renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [a, await daily('B')] });
  const text = renderIssue({ previousBody, branch: 'main', date: 'December 18, 2026', agents: [a], failure: 'The next agent failed.' });
  assert.equal((text.match(/### A/g) ?? []).length, 1);
  assert.equal((text.match(/### B/g) ?? []).length, 1);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: disabling failure posts restores previous service output exactly`, async () => {
  const s = await setup({ mode, fixtures: ['service-unavailable'], github: { issues: mode === 'daily' ? [{ ...await oldIssue(), state: 'open' }] : [] } });
  s.deps.env.CF_ACTION_FAILURE_POSTS = 'false';
  const old = mode === 'daily' ? s.gh.issues[0].body : null;
  assert.equal(await run(s.deps), 0);
  const prefix = "The daily check on December 18, 2026 could not run because Counterfact was unavailable. The findings below are from the last check that ran. " + discussionsHelp;
  const expected = mode === 'daily'
    ? old.replace('\n\n<!-- counterfact-agent:', '\n\n' + prefix + '\n\n<!-- counterfact-agent:').split('<!-- counterfact-agent:Qg -->')[0].trimEnd()
    : '<!-- counterfact-action -->\n\n## Counterfact\n\n### A\n\nCounterfact was unavailable; this pull request was not checked. ' + discussionsHelp;
  assert.equal(mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body, expected);
});

test('disabling result recovery leaves recorded findings in the summary and skips the store', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded'] });
  s.deps.env.CF_ACTION_RESULTS_CACHE = 'false';
  const storeCalls = [];
  s.deps.resultStore = { save: async () => storeCalls.push('save'), load: async () => storeCalls.push('load') };
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), 0); assert.deepEqual(storeCalls, []);
  assert.match(await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), /Approval is missing/);
});

for (const issue of ['missing section', 'stale commit', 'baseline note']) test(`a missing recovery entry warns when the issue has ${issue}`, async () => {
  const previous = { ...await oldIssue(), state: 'open' };
  if (issue === 'missing section') previous.body = renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('B')] });
  if (issue === 'baseline note') previous.body = renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-unchanged')] });
  const s = await setup({ mode: 'daily', fixtures: ['daily-unchanged'], github: { issues: [previous] } });
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), 0);
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /could not recover the recorded findings/);
  assert.match(summary, /Findings return after the agent's files change/);
  assert.doesNotMatch(summary, /try recovery again/);
  assert.equal(s.annotations.filter(a => a.kind === 'warning').length, 1);
  if (issue === 'stale commit') assert.match(s.gh.issues[0].body, /Approval is missing/);
  else assert.doesNotMatch(s.gh.issues[0]?.body ?? '', /Counterfact checked commit/);
});

for (const loadFails of [false, true]) test(`an accurate issue needs no recovery warning when cache load fails: ${loadFails}`, async () => {
  const baseline = (await fixture('daily-unchanged')).stdout.ci.baseline;
  const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded', baseline.commit)] });
  const s = await setup({ mode: 'daily', fixtures: ['daily-unchanged'], github: { issues: [{ number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'open', body }] } });
  s.deps.resultStore = { save: async () => {}, load: async () => { if (loadFails) throw Error('cache unavailable'); return null; } };
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), 0);
  assert.deepEqual(s.annotations, [{ kind: 'notice', message: 'A has not changed since its last recorded check, so no run was used.' }]);
  assert.equal(s.gh.issues[0].body, body); assert.deepEqual(issueWrites(s.gh), []);
  assert.doesNotMatch(await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), /could not recover|try recovery again/);
});


test('disabling failure posts restores the prior configuration reply exactly', async () => {
  const s = await setup({ config: 'version: 999' }); s.deps.env.CF_ACTION_FAILURE_POSTS = 'false';
  assert.equal(await run(s.deps), 1);
  assert.equal(s.gh.comments[0].body, "<!-- counterfact-action -->\n\n## Counterfact\n\nThis check didn't run: counterfact.yml must contain version: 1.");
  const daily = await setup({ mode: 'daily', config: 'version: 999' }); daily.deps.env.CF_ACTION_FAILURE_POSTS = 'false';
  assert.equal(await run(daily.deps), 1); assert.deepEqual(daily.gh.issues, []);
});

test('long realistic stderr cannot remove earlier findings from a failed requested check', async () => {
  const s = await setup(); assert.equal(await run(s.deps), 0);
  const output = await fixture('remote-required');
  output.stdout.error.message = "Counterfact couldn't find an agent prompt in this folder.";
  output.stderr = `Elapsed: 2m. Estimated finish: 3m.\n${output.stdout.error.message}\nAGENTS.md: repository guidance [coding-guide]\n${'diagnostic '.repeat(7000)}`;
  const file = join(s.deps.tempDir, 'long-stderr.json'); await writeFile(file, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  assert.equal(await run(s.deps), 1);
  const body = s.gh.comments[0].body;
  assert.match(body, /Approval is missing/); assert.doesNotMatch(body, /Elapsed|Estimated finish/);
  assert.equal((body.match(/couldn't find an agent prompt/g) ?? []).length, 1);
  assert.ok(body.length < 5000);
});

for (const mode of ['daily', 'pull_request']) for (const stream of ['stderr', 'stdout']) test(`${mode}: diagnostics redact tokens crossing the cutoff in ${stream}`, async () => {
  const s = await setup({ mode });
  const output = await fixture('remote-required');
  output[stream] = 'x'.repeat(1988) + '\n' + s.deps.env.CF_ACTION_TOKEN + ' trailing diagnostics';
  const file = join(s.deps.tempDir, 'cutoff-token.json');
  await writeFile(file, JSON.stringify(output)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), stream === 'stderr' ? 1 : 0);
  for (const text of [mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.doesNotMatch(visible(text), /cf_secret/);
    assert.ok(visible(text).includes('[redacted]'));
    assert.ok(text.length < 3500);
  }
});

for (const mode of ['daily', 'pull_request']) for (const failure of ['permission', 'installation']) test(`${mode}: ${failure} reports its known cause without an Action-error prefix`, async () => {
  const s = await setup({ mode, token: failure === 'permission' ? '' : 'cf_secret_action' });
  if (failure === 'installation') s.deps.cli.resolve = [process.execPath, '-e', 'process.exit(1)'];
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  assert.equal(await run(s.deps), 1);
  for (const text of [mode === 'daily' ? s.gh.issues[0].body : s.gh.comments[0].body, await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8')]) {
    assert.doesNotMatch(text, /Action encountered an error/);
    assert.match(text, failure === 'permission' ? /could not sign in.*id-token: write/ : /could not be installed from npm/);
  }
});

for (const loadFails of [false, true]) test(`a clean recorded check with no issue stays quiet after cache loss: ${loadFails}`, async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded-clean'] });
  s.deps.resultStore = { save: async () => {}, load: async () => { if (loadFails) throw Error('cache unavailable'); return null; } };
  assert.equal(await run(s.deps), 0);
  assert.deepEqual(s.gh.issues, []);
  const unchanged = await fixture('daily-unchanged');
  unchanged.stdout.ci.baseline.commit = s.deps.target.sha;
  unchanged.stdout.ci.baseline.checkId = (await fixture('daily-recorded-clean')).stdout.checkId;
  const file = join(s.deps.tempDir, 'unchanged-clean.json');
  await writeFile(file, JSON.stringify(unchanged)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'unchanged-summary.md');
  s.annotations.length = 0;
  setClock(s, '2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.deepEqual(s.gh.issues, []);
  assert.equal(s.annotations.filter(a => a.kind === 'warning').length, 0);
  assert.ok(s.logs.some(line => /could not recover the recorded/.test(line)));
  assert.doesNotMatch(await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), /could not recover/);
});

for (const loadFails of [false, true]) for (const findings of [false, true]) test(`a closed issue at an older commit stays quiet after cache loss: ${loadFails}, earlier findings: ${findings}`, async () => {
  const previous = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
    body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', findings ? 'daily-recorded' : 'daily-recorded-clean', 'older123456789')] }) + (findings ? '' : '\n<!-- counterfact-action:closed-clean -->') };
  const s = await setup({ mode: 'daily', fixtures: ['daily-recorded-clean'], github: { issues: [previous] } });
  s.deps.resultStore = { save: async () => {}, load: async () => { if (loadFails) throw Error('cache unavailable'); return null; } };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, previous.body);
  const unchanged = await fixture('daily-unchanged');
  unchanged.stdout.ci.baseline.commit = s.deps.target.sha;
  unchanged.stdout.ci.baseline.checkId = (await fixture('daily-recorded-clean')).stdout.checkId;
  const file = join(s.deps.tempDir, 'unchanged-closed.json');
  await writeFile(file, JSON.stringify(unchanged)); s.deps.env.CF_FAKE_CLI_FIXTURES = file;
  for (const day of ['19', '20']) {
    s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, `summary-${day}.md`);
    s.annotations.length = 0; s.logs.length = 0;
    setClock(s, `2026-12-${day}T20:00:00Z`);
    assert.equal(await run(s.deps), 0);
    assert.equal(s.annotations.filter(a => a.kind === 'warning').length, 0);
    assert.ok(s.logs.some(line => /could not recover the recorded results/.test(line)));
    assert.doesNotMatch(await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8'), /could not recover/);
    assert.equal(s.gh.issues[0].state, 'closed'); assert.equal(s.gh.issues[0].body, previous.body);
    assert.deepEqual(issueWrites(s.gh), []);
  }
});

for (const findings of [false, true]) test(`disabling failure posts clears an allowance notice after a CLI input error, earlier findings: ${findings}`, async () => {
  const s = await setup({ mode: 'daily', github: { issues: findings ? [{ ...await oldIssue(), state: 'open' }] : [] } });
  s.deps.env.CF_ACTION_FAILURE_POSTS = 'false';
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const sections = parseSections(s.gh.issues[0].body);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['remote-required'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 1);
  assert.doesNotMatch(s.gh.issues[0].body, /The daily check didn't run:|CLI reported an error/);
  assert.deepEqual(parseSections(s.gh.issues[0].body), new Map([...sections].filter(([name]) => name === 'A')));
  assert.match(s.gh.issues[0].body, /counterfact-action:refusal:/);
});

for (const findings of [false, true]) for (const failure of ['configuration', 'sign-in', 'installation', 'unexpected', 'input']) test(`an allowance notice survives a three-day ${failure} failure sequence, earlier findings: ${findings}`, async () => {
  const s = await setup({ mode: 'daily', github: { issues: findings ? [{ ...await oldIssue(), state: 'open' }] : [] } });
  const configPath = join(s.workspace, 'counterfact.yml');
  const config = await readFile(configPath, 'utf8');
  const read = s.deps.readFile;
  const section = findings ? parseSections(s.gh.issues[0].body).get('A') : null;
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const marker = s.gh.issues[0].body.match(/<!-- counterfact-action:refusal:[A-Za-z0-9_-]+ -->/)[0];
  setClock(s, '2026-12-19T20:00:00Z');
  if (failure === 'configuration') await writeFile(configPath, 'version: 999');
  if (failure === 'sign-in') s.deps.env.CF_ACTION_TOKEN = '';
  if (failure === 'installation') s.deps.cli.resolve = '/counterfact-test-no-such-cli';
  if (failure === 'unexpected') s.deps.readFile = async () => { throw Error('event file unavailable'); };
  if (failure === 'input') s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['remote-required'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), failure === 'unexpected' ? 0 : 1);
  const failed = s.gh.issues[0].body;
  assert.match(failed, /needs a correction|id-token: write|could not be installed|event file unavailable|CLI reported an error/);
  assert.ok(failed.includes(marker));
  assert.ok(failed.includes(monthlyMessage.replace(/^This/, 'this')));
  assert.equal((failed.match(/The findings below are from the last check that ran\./g) ?? []).length, findings ? 1 : 0);
  if (findings) assert.equal(parseSections(failed).get('A'), section);
  await writeFile(configPath, config); s.deps.env.CF_ACTION_TOKEN = 'cf_secret_action';
  delete s.deps.cli.resolve; s.deps.readFile = read;
  await setRefusal(s);
  setClock(s, '2026-12-20T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  const shown = s.gh.issues[0].body;
  assert.ok(shown.includes(marker));
  assert.ok(shown.includes(monthlyMessage.replace(/^This/, 'this')));
  assert.doesNotMatch(shown, /needs a correction|id-token: write|could not be installed|event file unavailable|CLI reported an error/);
  assert.equal((shown.match(/The findings below are from the last check that ran\./g) ?? []).length, findings ? 1 : 0);
  if (findings) assert.equal(parseSections(shown).get('A'), section);
  const writes = issueWrites(s.gh).length;
  assert.equal(await run(s.deps), 0);
  assert.equal(issueWrites(s.gh).length, writes);
});

for (const updating of [false, true]) test(`final PR publication retries temporary failures without repeating analysis, existing comment: ${updating}`, async () => {
  const s = await setup();
  if (updating) {
    const { acknowledgeComment } = await import('../src/comment.mjs');
    await acknowledgeComment(s.gh, { ...s.deps.target, env: { GITHUB_RUN_ID: '1234', GITHUB_REPOSITORY: 'owner/repo' } });
  }
  const method = updating ? 'updateIssueComment' : 'createIssueComment';
  const publish = s.gh[method]; let attempts = 0;
  s.gh[method] = async (...args) => { if (++attempts < 3) throw new GitHubError(503, 'Temporary GitHub error.'); return publish(...args); };
  assert.equal(await run(s.deps), 0);
  assert.equal(s.calls.length, 1);
  assert.equal(s.gh.comments.length, 1);
  assert.match(s.gh.comments[0].body, /Approval is missing/);
  assert.doesNotMatch(s.gh.comments[0].body, /is running|counterfact-action:running/);
  assert.deepEqual(s.sleeps, [1000, 2000]);
  assert.equal(s.annotations.filter(a => a.kind === 'warning').length, 0);
});

for (const mode of ['daily', 'pull_request']) test(`${mode}: failure publication errors do not claim a check ran`, async () => {
  const s = await setup({ mode, config: 'version: 999' });
  s.deps.env.GITHUB_STEP_SUMMARY = join(s.deps.tempDir, 'summary.md');
  s.gh[mode === 'daily' ? 'createIssue' : 'createIssueComment'] = async () => { throw new GitHubError(503, 'Temporary GitHub error.'); };
  assert.equal(await run(s.deps), 1);
  assert.equal(s.calls.length, 0);
  const summary = await readFile(s.deps.env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /needs a correction/);
  assert.match(summary, /could not (post|update)/);
  assert.doesNotMatch(summary, /Counterfact checked/);
  assert.doesNotMatch(JSON.stringify(s.annotations), /Counterfact checked/);
});
