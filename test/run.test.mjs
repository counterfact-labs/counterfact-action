import test from 'node:test';import assert from 'node:assert/strict';import { writeFile,readFile,mkdir,symlink } from 'node:fs/promises';import { spawn } from 'node:child_process';import { join } from 'node:path';
import { run } from '../src/run.mjs';import { createFakeGitHub } from './helpers/fake-github.mjs';import { fakeOptions,fixture } from './helpers/cli.mjs';import { renderIssue,parseSections } from '../src/issue.mjs';import { daily } from './helpers/outcomes.mjs';import { GitHubError } from '../src/github.mjs';
const discussionsHelp = 'Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions';
async function setup({fixtures=['pr-new-and-fixed'],agents=1,mode='pull_request',github={},config,token='cf_secret_action',failOnNew='false'}={}){
 const o=await fakeOptions(fixtures);const workspace=join(o.cwd,'workspace');await mkdir(join(workspace,'skills/counterfact'),{recursive:true});await writeFile(join(workspace,'skills/counterfact/SKILL.md'),'prompt');await writeFile(join(workspace,'b.md'),'second prompt');
 await writeFile(join(workspace,'counterfact.yml'),config??JSON.stringify({version:1,agents:[{name:'A',files:[{path:'skills/counterfact/SKILL.md',role:'prompt'}]},...(agents>1?[{name:'B',files:[{path:'b.md',role:'prompt'}]}]:[])]}));
 const eventPath=join(o.cwd,'event.json');await writeFile(eventPath,JSON.stringify({repository:{default_branch:'main'}}));const annotations=[],logs=[];let time=Date.parse('2026-12-18T20:00:00Z');const sleeps=[];const calls=[];
 const deps={env:{...o.env,CF_ACTION_TOKEN:token,CF_ACTION_FAIL_ON_NEW:failOnNew,GITHUB_WORKSPACE:workspace,GITHUB_EVENT_PATH:eventPath},target:mode==='daily'?{mode,branch:'main',sha:'abc123456789'}:{mode,number:7,headSha:'abc123456789',skip:null},github:createFakeGitHub(github),cli:{command:o.command,spawn:(...args)=>{calls.push(args);return spawn(...args);}},tempDir:o.cwd,now:()=>time,sleep:async n=>{time+=n;sleeps.push(n);},annotate:(kind,message)=>kind==='log'?logs.push(message):annotations.push({kind,message})};
 return {deps,annotations,logs,calls,sleeps,gh:deps.github,workspace};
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  assert.equal(issueWrites(s.gh).length, 1);
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['service-unavailable'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  assert.equal(issueWrites(s.gh).length, 1);
  s.deps.now = () => Date.parse('2027-01-01T20:00:00Z');
  s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['daily-recorded'])).env.CF_FAKE_CLI_FIXTURES;
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(issue.state, 'open');
  assert.match(issue.body, /\*\*Findings\*\*/);
  assert.doesNotMatch(issue.body, /counterfact-action:(?:closed-clean|allowance-only)/);
  issue.state = 'closed';
  s.deps.now = () => Date.parse('2027-01-02T20:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
});

test('a partial recovery without findings preserves reopening after an allowance-only dismissal', async () => {
  const s = await setup({ mode: 'daily', agents: 2 });
  await setRefusal(s);
  assert.equal(await run(s.deps), 0);
  const issue = s.gh.issues[0];
  issue.state = 'closed';
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
  const partial = await fakeOptions(['daily-recorded-clean', 'service-unavailable']);
  s.deps.env.CF_FAKE_CLI_FIXTURES = partial.env.CF_FAKE_CLI_FIXTURES;
  await writeFile(s.deps.env.CF_FAKE_CLI_COUNTER, '0');
  assert.equal(await run(s.deps), 0);
  assert.equal(issue.state, 'closed');
  s.deps.now = () => Date.parse('2026-12-20T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T03:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, shown);
  assert.equal(issueWrites(s.gh).length, 1);
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
test('service failures retry, warn, comment, and succeed',async()=>{const s=await setup({fixtures:['service-unreachable']});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,5);assert.deepEqual(s.sleeps,[15000,30000,60000,120000]);assert.ok(s.annotations.some(a=>a.kind==='warning'&&a.message.startsWith('Counterfact was unavailable, so A was not checked: ')));assert.match(s.gh.comments[0].body,/Counterfact was unavailable; this pull request was not checked\./);});
test('out of runs stops later agents and is not retried',async()=>{const s=await setup({fixtures:['out-of-runs'],agents:2,github:{pullFiles:['skills/counterfact/SKILL.md','b.md']}});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,1);assert.deepEqual(s.sleeps,[]);const b=s.gh.comments[0].body;assert.equal((b.match(/This check didn't run:/g)||[]).length,1);assert.equal((b.match(/\]\(https/g)||[]).length,1);assert.ok(b.includes('[Choose a plan](https://app.counterfactlabs.example/plan).'));});
test('missing origin fails with the CLI message',async()=>{const s=await setup({fixtures:['remote-required']});assert.equal(await run(s.deps),1);assert.match(s.annotations[0].message,/Git remote named origin/);});
for(const [compare,stale] of [[{files:['README.md'],complete:true},false],[{files:['skills/counterfact/SKILL.md'],complete:true},true],[{files:[],complete:false},true]])test(`stale baseline ${JSON.stringify(compare)}`,async()=>{const s=await setup({github:{compare}});assert.equal(await run(s.deps),0);assert.equal(s.gh.comments[0].body.includes('changed after that commit'),stale);});
test('null baseline commit skips compare API',async()=>{const s=await setup({fixtures:['pr-baseline-commit-null']});assert.equal(await run(s.deps),0);assert.equal(s.gh.calls.filter(c=>c.method==='compareFiles').length,0);});
for(const [status,exit,kind] of [[403,1,'error'],[500,0,'warning']])test(`comment error ${status}`,async()=>{const s=await setup();s.gh.createIssueComment=async()=>{throw new GitHubError(status,'denied');};assert.equal(await run(s.deps),exit);assert.equal(s.annotations.at(-1).kind,kind);assert.match(s.annotations.at(-1).message,status===403?/pull-requests: write/:/could not post its comment/);});
test('daily records every agent and creates one issue',async()=>{const s=await setup({mode:'daily',agents:2,fixtures:['daily-recorded','daily-recorded-clean'],failOnNew:'true'});assert.equal(await run(s.deps),0);assert.equal(s.calls.length,2);const log=(await readFile(s.deps.env.CF_FAKE_CLI_ARGV_LOG,'utf8')).trim().split('\n').map(JSON.parse);assert.ok(log.every(l=>l.args.at(-2)==='--record-baseline'&&l.args.at(-1)==='main'));assert.equal(s.gh.issues.length,1);assert.equal(parseSections(s.gh.issues[0].body).size,2);assert.deepEqual(s.annotations,[{kind:'notice',message:'Counterfact recorded a check of A on main.'},{kind:'notice',message:'Counterfact recorded a check of B on main.'}]);});
test('unchanged daily leaves the issue alone',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-unchanged'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(s.gh.issues[0].body,old.body);assert.equal(s.gh.calls.filter(c=>c.method==='updateIssue').length,0);assert.deepEqual(s.annotations,[{kind:'notice',message:'A has not changed since its last recorded check, so no run was used.'},{kind:'notice',message:'B has not changed since its last recorded check, so no run was used.'}]);});
test('one changed daily agent updates only its section',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-unchanged','daily-recorded-clean'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(parseSections(s.gh.issues[0].body).get('A'),parseSections(old.body).get('A'));assert.match(parseSections(s.gh.issues[0].body).get('B'),/No problems found/);});
test('daily refusal keeps previous section and status line',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-recorded-clean','daily-run-limit'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(parseSections(s.gh.issues[0].body).get('B'),parseSections(old.body).get('B'));assert.ok(s.gh.issues[0].body.includes("this account has used today's run, and the Free plan includes 1 run a day."));});
test('superseded daily notices and keeps previous sections',async()=>{const old=await oldIssue();const s=await setup({mode:'daily',agents:2,fixtures:['daily-superseded'],github:{issues:[old]}});assert.equal(await run(s.deps),0);assert.equal(s.gh.issues[0].body,old.body);assert.equal(s.annotations[0].message,'A later check of A on main was already recorded, so this check was saved without replacing it.');});
test('issue 403 fails with permission fix',async()=>{const s=await setup({mode:'daily',fixtures:['daily-recorded']});s.gh.createIssue=async()=>{throw new GitHubError(403,'denied');};assert.equal(await run(s.deps),1);assert.match(s.annotations.at(-1).message,/issues: write/);});
test('unexpected exception warns and succeeds',async()=>{const s=await setup();s.gh.listPullFiles=async()=>{throw new TypeError('broken');};assert.equal(await run(s.deps),0);assert.deepEqual(s.annotations,[{kind:'warning',message:'The Counterfact Action stopped unexpectedly, so nothing was checked: broken' + ' ' + discussionsHelp}]);});
test('token is redacted from annotations and rendered text',async()=>{for(const mode of ['pull_request','daily']){const s=await setup({mode,fixtures:[mode==='daily'?'daily-recorded':'pr-new-and-fixed']});const p=join(s.deps.tempDir,'token-fixture.json');const f=JSON.parse(await readFile(s.deps.env.CF_FAKE_CLI_FIXTURES,'utf8'));f.stdout.findings[0].title='contains '+s.deps.env.CF_ACTION_TOKEN;await writeFile(p,JSON.stringify(f));s.deps.env.CF_FAKE_CLI_FIXTURES=p;assert.equal(await run(s.deps),0);assert.doesNotMatch(JSON.stringify([s.annotations,s.gh.comments,s.gh.issues]),/cf_secret_action/);assert.doesNotMatch((s.gh.comments[0]?.body??s.gh.issues[0]?.body??'').replaceAll('\\','').replaceAll('\u2060',''),/cf_secret_action/,'the visible Markdown must not contain the token');}});
for (const mode of ['daily', 'pull_request']) test(`${mode}: exhausted time limit warns for each unchecked agent and succeeds`,async()=>{
 const s=await setup({mode,agents:2,fixtures:['service-unavailable'],github:{pullFiles:['skills/counterfact/SKILL.md','b.md']}});let clock=Date.parse('2026-12-18T20:00:00Z');s.deps.now=()=>clock;
 s.deps.cli.spawn=(...args)=>{s.calls.push(args);clock+=26*60_000;return spawn(...args);};
 assert.equal(await run(s.deps),0);assert.equal(s.calls.length,1);assert.deepEqual(s.sleeps,[]);assert.deepEqual(s.annotations,[{kind:'warning',message:"Counterfact reached this check's 25-minute time limit, so A was not checked." + ' ' + discussionsHelp},{kind:'warning',message:"Counterfact reached this check's 25-minute time limit, so B was not checked." + ' ' + discussionsHelp}]);// A daily check with no findings opens no issue; the warnings above still show on the run.
 assert.equal(mode==='daily'?s.gh.issues.length:s.gh.comments.length,mode==='daily'?0:1);
});
test('retry backoff does not cross the overall analysis deadline',async()=>{
 const config=JSON.stringify({version:1,agents:['A','B','C'].map(name=>({name,files:[{path:'b.md',role:'prompt'}]}))});
 const s=await setup({mode:'daily',config,fixtures:['daily-recorded','daily-recorded','service-unavailable']});const start=Date.parse('2026-12-18T20:00:00Z');let clock=start;const advances=[900000,598000,1000];s.deps.now=()=>clock;
 s.deps.cli.spawn=(...args)=>{clock+=advances[s.calls.length]??0;s.calls.push(args);return spawn(...args);};s.deps.sleep=async n=>{s.sleeps.push(n);clock+=n;};
 assert.equal(await run(s.deps),0);assert.equal(s.calls.length,3);assert.deepEqual(s.sleeps,[1000]);assert.equal(clock-start,25*60_000);assert.deepEqual(s.annotations.at(-1),{kind:'warning',message:"Counterfact reached this check's 25-minute time limit, so C was not checked." + ' ' + discussionsHelp});
});
test('a CLI stopped by the remaining overall time reports the 25-minute warning', async t => {
  const s = await setup({ mode: 'daily', agents: 2, fixtures: ['daily-recorded'] });
  let clock = Date.parse('2026-12-18T20:00:00Z');
  s.deps.now = () => clock;
  const realSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, milliseconds, ...args) =>
    realSetTimeout(callback, milliseconds === 10_000 ? 1 : milliseconds, ...args));
  s.deps.cli.spawn = (...args) => {
    if (s.calls.length === 0) clock += 25 * 60_000 - 50;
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
  assert.deepEqual(s.annotations, [{ kind: 'error', message: 'The Counterfact CLI 0.4.16 could not be installed from npm, so nothing was checked. Run the job again, and check that the runner can reach the npm registry. ' + discussionsHelp }]);
  assert.equal(s.gh.issues.length, 0);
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
  earlier.deps.now = () => Date.parse('2026-12-18T19:59:00Z');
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

for (const fixture of ['daily-run-limit', 'service-unavailable']) {
  test(`${fixture} with no issue opens none`, async () => {
    const s = await setup({ mode: 'daily', fixtures: [fixture] });
    await run(s.deps);
    assert.equal(s.gh.issues.length, 0);
  });
  test(`${fixture} leaves an issue the action closed closed`, async () => {
    const old = { number: 3, title: 'Counterfact: agent check', userType: 'Bot', state: 'closed',
      body: renderIssue({ previousBody: null, branch: 'main', date: 'December 17, 2026', agents: [await daily('A', 'daily-recorded-clean')] }) + '\n<!-- counterfact-action:closed-clean -->' };
    const s = await setup({ mode: 'daily', fixtures: [fixture], github: { issues: [old] } });
    await run(s.deps);
    assert.equal(s.gh.issues[0].state, 'closed');
    assert.ok(!s.gh.calls.some(c => c.method === 'createIssue' || c.method === 'updateIssue'));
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
  s.deps.now = () => Date.parse('2027-01-01T07:59:00Z');
  assert.equal(await run(s.deps), 0);
  s.deps.now = () => Date.parse('2027-01-01T08:01:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal((mode === 'daily' ? issueWrites(s.gh) : commentWrites(s.gh)).length, 2);
});

test('a PR daily refusal without a reset gets a fresh notice on the next Pacific day', async () => {
  const s = await setup();
  await setRefusal(s, { code: 'daily_run_limit', resetsAt: null });
  assert.equal(await run(s.deps), 0);
  s.deps.now = () => Date.parse('2026-12-19T03:00:00Z');
  assert.equal(await run(s.deps), 0);
  assert.equal(commentWrites(s.gh).length, 1);
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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

test('the off switch restores both outage and refusal lines in a mixed daily run exactly', async () => {
  const s = await setup({ mode: 'daily', agents: 2, fixtures: [...Array(5).fill('service-unavailable'), 'out-of-runs'], github: { issues: [{ ...await oldIssue(), state: 'open' }] } });
  s.deps.env.CF_ACTION_RUNOUT_ONCE = 'false';
  const legacy = await readFile(new URL('./fixtures/legacy/daily-refusal.md', import.meta.url), 'utf8');
  const expected = legacy.replace('\n\nThe daily check on December 18, 2026 did not run:', '\n\nThe daily check on December 18, 2026 could not run because Counterfact was unavailable. The findings below are from the last check that ran. ' + discussionsHelp + '\n\nThe daily check on December 18, 2026 did not run:');
  assert.equal(await run(s.deps), 0);
  assert.equal(s.gh.issues[0].body, expected);
  assert.equal(s.gh.issues.length, 1);
  assert.equal(s.calls.length, 6);
  assert.ok(s.annotations.some(a => a.message.startsWith('Counterfact was unavailable, so A was not checked:')));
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
  s.deps.now = () => Date.parse('2026-12-19T20:00:00Z');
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
  assert.match(body, /### A\n\nCounterfact could not check A: COUNTERFACT\\_TOKEN is malformed\. Set it to a valid token without spaces or line breaks\./);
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
  assert.doesNotMatch(body, /was unavailable/);
  assert.match(s.annotations[0].message, /^Counterfact analyzed A, but the Action could not read the result \(ci\)/);
});

test('a request that checks nothing keeps the last results in the reply and says why it did not run', async () => {
  const cases = [
    { name: 'first refusal in a period', prepare: s => setRefusal(s, { code: 'daily_run_limit', message: "This account has used today's run, and the Free plan includes 1 run a day.", resetsAt: '2026-12-19T08:00:00Z' }), reason: /This check didn't run: this account has used today's run, and the Free plan includes 1 run a day\./, exit: 0 },
    { name: 'outage', prepare: async s => { s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['service-unreachable'])).env.CF_FAKE_CLI_FIXTURES; }, reason: /Counterfact was unavailable, so A was not checked: /, exit: 0 },
    { name: 'rejected token', prepare: async s => { s.deps.env.CF_FAKE_CLI_FIXTURES = (await fakeOptions(['input-empty-token'])).env.CF_FAKE_CLI_FIXTURES; }, reason: /Counterfact could not check A: COUNTERFACT\\_TOKEN is malformed\./, exit: 1 },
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
  assert.doesNotMatch(body, /was unavailable/);
  assert.match(body, /could not check A/);
  assert.match(body, /Approval is missing/);
});

test('without earlier results an unchecked request keeps its current reply', async () => {
  const s = await setup({ fixtures: ['service-unreachable'] });
  assert.equal(await run(s.deps), 0);
  assert.match(s.gh.comments[0].body, /Counterfact was unavailable; this pull request was not checked\./);
  assert.doesNotMatch(s.gh.comments[0].body, /last check that ran/);
});

test('a requested check with a counterfact.yml problem says so in the reply', async () => {
  const bad = await setup({ config: 'version: 1\nagents:\n  - name: "A"\n    files: [\n' });
  assert.equal(await run(bad.deps), 1);
  assert.equal(bad.gh.comments.length, 1);
  assert.match(bad.gh.comments[0].body, /^<!-- counterfact-action -->\n\n## Counterfact\n\nThis check didn't run: counterfact\.yml could not be read as YAML: /);
  assert.match(bad.annotations[0].message, /^counterfact\.yml could not be read as YAML/);
  const missing = await setup({ config: JSON.stringify({ version: 1, agents: [{ name: 'A', files: [{ path: 'skills/counterfact/SKILL.md', role: 'prompt' }, { path: 'gone.md', role: 'prompt' }] }] }) });
  assert.equal(await run(missing.deps), 1);
  assert.match(missing.gh.comments[0].body, /This check didn't run: agent "A" lists gone\.md, but that file does not exist in this commit\. Update counterfact\.yml to match the agent's files\./);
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
  assert.match(body, /This check didn't run: counterfact\.yml could not be read as YAML: /);
  assert.match(body, /The findings below are from the last check that ran\./);
  assert.match(body, /Approval is missing/);
  assert.ok(body.indexOf("This check didn't run") < body.indexOf('Counterfact checked commit'));
});
test('a CLI that cannot start records the spawn code and exit code in a plain log line',async()=>{const s=await setup({fixtures:['service-unreachable']});s.deps.cli.spawn=()=>{throw Object.assign(new Error('spawn npx ENOENT /secret'),{code:'ENOENT'});};assert.equal(await run(s.deps),0);assert.ok(s.logs.length>0);assert.ok(s.logs.every(line=>line==='Counterfact failure detail: step=analysis code=ENOENT'));});
test('a failed comment records the GitHub status without its message',async()=>{const s=await setup();s.gh.createIssueComment=async()=>{throw new GitHubError(422,'Validation Failed cf_secret');};assert.equal(await run(s.deps),0);assert.match(s.logs.at(-1),/^Counterfact failure detail: step=comment name=GitHubError status=422 at=[a-z]+\.mjs:\d+$/);assert.doesNotMatch(s.logs.join('\n'),/cf_secret|Validation/);});

// CI-40: the job annotation names the plan link once, in plain text.
test('a refusal annotation names the plan link once', async () => {
  const s = await setup({ mode: 'daily', fixtures: ['daily-run-limit'] });
  assert.equal(await run(s.deps), 0);
  const warning = s.annotations.find(a => a.message.startsWith('Counterfact did not check A:'));
  assert.equal(warning.message, "Counterfact did not check A: this account has used today's run, and the Free plan includes 1 run a day. Runs are available again on January 1 at 12:00 AM Pacific. Choose a plan: https://app.counterfactlabs.example/plan");
});
