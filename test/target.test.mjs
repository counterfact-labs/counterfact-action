import test from 'node:test';import assert from 'node:assert/strict';
import { readFile, mkdtemp } from 'node:fs/promises';import { join } from 'node:path';import { tmpdir } from 'node:os';
import { resolveTarget } from '../src/target.mjs';import { gate } from '../src/gate.mjs';
import { createFakeGitHub } from './helpers/fake-github.mjs';
async function event(name){return {eventName:name.startsWith('dispatch')?'workflow_dispatch':name.startsWith('comment')?'issue_comment':name==='pull-request'?'pull_request':name,payload:JSON.parse(await readFile(new URL(`./fixtures/events/${name}.json`,import.meta.url),'utf8')),defaultBranch:'main',sha:'abc1234'};}
function fake({permission='write',open=true,fork=false}={}){const calls=[];return {calls,branchHeadSha:async()=> 'abc1234',permission:async login=>{calls.push(['permission',login]);return permission;},getPull:async n=>{calls.push(['getPull',n]);return {number:n,headSha:'head123',open,draft:true,fork};}};}
for(const name of ['schedule','dispatch-daily','dispatch-pr','comment-request','comment-request-padded'])test(`target for ${name}`,async()=>assert.deepEqual(await resolveTarget(await event(name),fake()),name==='schedule'||name==='dispatch-daily'?{mode:'daily',branch:'main',sha:'abc1234'}:{mode:'pull_request',number:7,headSha:'head123',skip:null}));
for(const permission of ['read','triage','none'])test(`ignores ${permission} without reading the pull request`,async()=>{const gh=fake({permission});assert.deepEqual(await resolveTarget(await event('comment-request'),gh),{mode:'skip',notice:'octo does not have write access to this repository, so the /counterfact request was ignored.'});assert.deepEqual(gh.calls,[['permission','octo']]);});
for(const name of ['comment-other','comment-request-uppercase','comment-edited','comment-by-bot'])test(`${name} is silent`,async()=>{const gh=fake();assert.deepEqual(await resolveTarget(await event(name),gh),{mode:'skip',notice:''});assert.deepEqual(gh.calls,[]);});
// README: "comments `/counterfact` on the pull request, with the command alone on the first line; other lines can follow."
for(const [body,accepted] of [['/counterfact',true],['/counterfact\nplease check the refund rule',true],['/counterfact\r\nthanks',true],['please run\n/counterfact',false],['/counterfact please',false],['/counterfactual',false],['> /counterfact',false]])test(`comment ${JSON.stringify(body)} is ${accepted?'accepted':'silent'}`,async()=>{const e=await event('comment-request');e.payload.comment.body=body;assert.deepEqual(await resolveTarget(e,fake()),accepted?{mode:'pull_request',number:7,headSha:'head123',skip:null}:{mode:'skip',notice:''});});
test('a request on an issue gives a notice',async()=>assert.match((await resolveTarget(await event('comment-on-issue'),fake())).notice,/only in pull request/));
test('closed pull requests are skipped',async()=>assert.deepEqual(await resolveTarget(await event('dispatch-pr'),fake({open:false})),{mode:'skip',reason:'closed',notice:'Pull request 7 is closed, so it was not checked.'}));
test('forks are targeted without checkout',async()=>assert.deepEqual(await resolveTarget(await event('dispatch-pr'),fake({fork:true})),{mode:'pull_request',number:7,headSha:'head123',skip:'fork'}));
for(const name of ['push','pull-request'])test(`${name} is unsupported`,async()=>assert.equal((await resolveTarget(await event(name),fake())).notice,`Counterfact checks once a day, on a /counterfact comment, or when the workflow is started by hand, so it ignored this ${name==='pull-request'?'pull_request':name} event.`));
for(const value of ['0','-1','1.5',' 7','7 ','12345678901','abc'])test(`rejects input ${value}`,async()=>{const e=await event('dispatch-pr');e.payload.inputs['pull-request']=value;assert.equal((await resolveTarget(e,fake())).mode,'invalid');});
test('gate writes target, checkout, and ref; invalid and unexpected outcomes stop checkout',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cf-gate-'));
 for(const [fixture,gh,expected,checkout] of [['schedule',fake(),0,true],['dispatch-pr',fake({fork:true}),0,false],['dispatch-pr-invalid',fake(),1,false],['dispatch-pr',{getPull:async()=>{throw Error('down');}},0,false]]){
 const e=await event(fixture);const file=join(dir,fixture);const messages=[];
 const status=await gate({env:{GITHUB_EVENT_NAME:e.eventName,GITHUB_EVENT_PATH:new URL(`./fixtures/events/${fixture}.json`,import.meta.url).pathname,GITHUB_SHA:'abc1234',GITHUB_OUTPUT:file},github:gh,annotate:(...a)=>messages.push(a)});
 assert.equal(status,expected);const output=await readFile(file,'utf8');assert.match(output,new RegExp(`checkout=${checkout}`));assert.match(output,/target=\{/);assert.match(output,/ref=/);
 }
});
test('manual daily run resolves the default branch instead of the selected workflow branch',async()=>{const e=await event('dispatch-daily');e.sha='feature-head';const gh={...fake(),branchHeadSha:async branch=>{assert.equal(branch,'main');return 'default-head';}};assert.deepEqual(await resolveTarget(e,gh),{mode:'daily',branch:'main',sha:'default-head'});});

for (const action of ['opened', 'reopened']) for (const pullFiles of [
  ['counterfact.yml'], ['.github/workflows/counterfact.yml'],
  ['README.md', 'counterfact.yml', '.github/workflows/counterfact.yml'],
]) test(`${action} setup PR touching ${pullFiles.join(', ')} is a report-only target`, async () => {
  const e = await event('setup-pr');
  e.eventName = 'pull_request'; e.payload.action = action;
  const github = createFakeGitHub({ pullFiles });
  assert.deepEqual(await resolveTarget(e, github), { mode: 'skip', setupPrOpened: true, number: 7, headSha: 'setup-head' });
  assert.deepEqual(github.calls, [{ method: 'listPullFiles', args: [7] }]);
});

const unsupportedPullRequest = { mode: 'skip', notice: 'Counterfact checks once a day, on a /counterfact comment, or when the workflow is started by hand, so it ignored this pull_request event.' };

for (const action of ['opened', 'reopened']) for (const pullFiles of [[], ['README.md'], ['nested/counterfact.yml'], ['counterfact.yaml'], ['.github/workflows/other.yml']]) {
  test(`${action} PR with unrelated files ${JSON.stringify(pullFiles)} retains its unsupported-event notice`, async () => {
    const e = await event('setup-pr'); e.eventName = 'pull_request'; e.payload.action = action;
    const github = createFakeGitHub({ pullFiles });
    assert.deepEqual(await resolveTarget(e, github), unsupportedPullRequest);
    assert.deepEqual(github.calls, [{ method: 'listPullFiles', args: [7] }]);
  });
}

for (const action of ['synchronize', 'edited', 'closed', 'ready_for_review', undefined]) {
  test(`${action} PR event retains its notice before reading changed files`, async () => {
    const e = await event('setup-pr'); e.eventName = 'pull_request'; e.payload.action = action;
    const github = createFakeGitHub({ pullFiles: ['counterfact.yml'] });
    assert.deepEqual(await resolveTarget(e, github), unsupportedPullRequest);
    assert.deepEqual(github.calls, []);
  });
}
