import test from 'node:test';
import assert from 'node:assert/strict';
import { createGitHub, GitHubError } from '../src/github.mjs';
import { serve, json } from './helpers/http.mjs';
async function gh(t,handler) { return createGitHub({apiUrl:await serve(t,handler),repo:'owner/repo',token:'test-token',fetch}); }
test('getPull detects forks, including a deleted fork, and sends API headers',async t=>{
 let head={full_name:'owner/repo'};
 const g=await gh(t,(req,res)=>{assert.equal(req.headers.authorization,'Bearer test-token'); assert.equal(req.headers['x-github-api-version'],'2022-11-28');assert.equal(req.headers['user-agent'],'counterfact-action');json(res,{number:7,state:'open',draft:true,head:{sha:'abc',repo:head},base:{sha:'base123',repo:{full_name:'owner/repo'}}});});
 assert.deepEqual(await g.getPull(7),{number:7,open:true,draft:true,headSha:'abc',baseSha:'base123',fork:false});
 head=null;assert.equal((await g.getPull(7)).fork,true);head={full_name:'other/repo'};assert.equal((await g.getPull(7)).fork,true);
});
test('listPullFiles follows pagination and includes previous names of renames',async t=>{
 const g=await gh(t,(req,res)=>{assert.match(req.url,/per_page=100/); if(req.url.includes('page=2'))json(res,[{filename:'b.md'}]); else json(res,[{filename:'new.md',previous_filename:'old.md'}],200,{link:`<http://${req.headers.host}/repos/owner/repo/pulls/7/files?per_page=100&page=2>; rel="next"`});});
 assert.deepEqual(await g.listPullFiles(7),['new.md','old.md','b.md']);
});
test('compareFiles marks 300 files and 404 as incomplete',async t=>{
 let mode=0; const g=await gh(t,(_req,res)=>json(res,mode===2?{message:'gone'}:{files:Array(mode===1?300:1).fill({filename:'a',previous_filename:'b'})},mode===2?404:200));
 assert.deepEqual(await g.compareFiles('old','new'),{files:['a','b'],complete:true});mode=1;assert.equal((await g.compareFiles('old','new')).complete,false);mode=2;assert.deepEqual(await g.compareFiles('old','new'),{files:[],complete:false});
});
test('compareFiles exposes the merge base used by the PR file diff', async t => {
  const g = await gh(t, (_req, res) => json(res, { files: [{ filename: 'counterfact.yml' }], merge_base_commit: { sha: 'merge-base' } }));
  assert.deepEqual(await g.compareFiles('base-tip', 'pr-head'), { files: ['counterfact.yml'], complete: true, mergeBaseSha: 'merge-base' });
});
test('permission prefers role_name and maps 404 to none',async t=>{
 let mode=0;const g=await gh(t,(_req,res)=>json(res,mode?{message:'gone'}:{role_name:'maintain',permission:'write'},mode?404:200));
 assert.equal(await g.permission('octo'),'maintain');mode=1;assert.equal(await g.permission('octo'),'none');
});
test('listBotIssues filters pull requests and follows pagination',async t=>{
 const g=await gh(t,(req,res)=>{if(req.url.includes('page=2'))json(res,[{number:3,title:'old',body:'text',user:{type:'Bot'}}]);else {assert.match(req.url,/state=all/);json(res,[{number:1,pull_request:{}},{number:2,title:'T',body:null,user:{type:'Bot'}}],200,{link:`<http://${req.headers.host}/repos/owner/repo/issues?page=2>; rel="next"`});}});
 assert.deepEqual((await g.listBotIssues()).map(x=>[x.number,x.body,x.userType]),[[2,'','Bot'],[3,'text','Bot']]);
});
test('comments paginate and writes send the expected JSON bodies',async t=>{
 const received=[];const g=await gh(t,async(req,res)=>{let body='';for await (const chunk of req)body+=chunk;received.push([req.method,req.url,body?JSON.parse(body):null]); if(req.method==='GET')json(res,[{id:5,body:'comment',user:{type:'Bot'}}]); else json(res,{number:9});});
 assert.deepEqual(await g.listIssueComments(7),[{id:5,body:'comment',userType:'Bot'}]);
 await g.createIssueComment(7,'new');await g.updateIssueComment(5,'edit');assert.deepEqual(await g.createIssue('T','B'),{number:9});await g.updateIssue(9,'updated');
 assert.deepEqual(received.slice(1).map(x=>[x[0],x[2]]),[['POST',{body:'new'}],['PATCH',{body:'edit'}],['POST',{title:'T',body:'B'}],['PATCH',{body:'updated'}]]);
});
test('GitHubError carries status without exposing the token',async t=>{
 const g=await gh(t,(_req,res)=>json(res,{message:'denied'},403));await assert.rejects(g.getPull(7),e=>e instanceof GitHubError&&e.status===403&&e.message==='denied');
});
test('branch names are escaped in branchHeadSha',async t=>{
 const g=await gh(t,(req,res)=>{assert.match(req.url,/feature%2Fx/);json(res,{sha:'head'});});assert.equal(await g.branchHeadSha('feature/x'),'head');
});
test('custom repository roles retain their effective permission',async t=>{const g=await gh(t,(_req,res)=>json(res,{role_name:'custom-developer',permission:'write'}));assert.equal(await g.permission('octo'),'write');});
test('pagination limits never turn an incomplete issue or comment lookup into an empty result',async()=>{
 for(const method of ['listBotIssues','listIssueComments']){
 let calls=0;const g=createGitHub({apiUrl:'http://fixture.local',repo:'o/r',token:'test',fetch:async()=>{calls++;return new Response('[]',{status:200,headers:{link:'<http://fixture.local/repos/o/r/issues?page='+String(calls+1)+'>; rel="next"'}});}});
 await assert.rejects(g[method](7),e=>e instanceof GitHubError&&e.status===0&&e.message==='GitHub returned more pages than the Counterfact Action can read in one check.');assert.equal(calls,method==='listBotIssues'?10:30);
 }
});
test('a stalled API request times out rather than hanging the workflow',async t=>{const apiUrl=await serve(t,(_req,res)=>{setTimeout(()=>json(res,{}),200);});const g=createGitHub({apiUrl,repo:'o/r',token:'test',timeoutMs:20});await assert.rejects(g.getPull(7),e=>e.name==='TimeoutError'||e.name==='AbortError');});

test('workflow history maps immutable run metadata and paginates runs and check jobs', async t => {
  const raw = { id: 1000, run_number: 10, run_attempt: 1, display_title: 'Counterfact issue_comment 7 100', event: 'issue_comment', created_at: '2026-12-26T19:00:00Z' };
  const g = await gh(t, (req, res) => {
    const url = new URL(req.url, 'http://fixture.local');
    if (url.pathname.endsWith('/runs/1000')) return json(res, raw);
    const jobs = url.pathname.endsWith('/jobs');
    if (jobs) assert.equal(url.searchParams.get('filter'), 'all');
    if (!jobs) {
      assert.equal(url.pathname, '/repos/owner/repo/actions/workflows/counterfact.yml/runs');
      assert.equal(url.searchParams.get('created'), '>=2026-12-26T19:00:00Z');
    }
    const second = url.searchParams.get('page') === '2';
    const data = jobs ? { jobs: [{ name: second ? 'check' : 'gate', conclusion: 'success' }] } : { workflow_runs: [{ ...raw, id: second ? 1200 : 1000, run_number: second ? 12 : 10 }] };
    json(res, data, 200, second ? {} : { link: `<http://${req.headers.host}${req.url}&page=2>; rel="next"` });
  });
  assert.deepEqual(await g.getWorkflowRun(1000), { id: 1000, number: 10, attempt: 1, title: raw.display_title, event: raw.event, createdAt: raw.created_at });
  assert.deepEqual((await g.listWorkflowRuns('counterfact.yml', raw.created_at)).map(run => run.number), [10, 12]);
  assert.deepEqual(await g.listWorkflowRunJobs(1000), [{ name: 'gate', conclusion: 'success' }, { name: 'check', conclusion: 'success' }]);
});

test('setup file reads use the accepted PR commit', async t => {
  const g = await gh(t, (req, res) => {
    assert.equal(req.url, '/repos/owner/repo/contents/counterfact.yml?ref=setup%2Fhead');
    return json(res, { type: 'file', encoding: 'base64', content: Buffer.from('version: 1\n').toString('base64') });
  });
  assert.equal(await g.getFileContent('counterfact.yml', 'setup/head'), 'version: 1\n');
});

test('setup stats individual paths without requesting a repository-wide tree and follows file symlinks', async t => {
  const urls = [];
  const g = await gh(t, (req, res) => {
    urls.push(req.url);
    if (req.url.includes('/contents/link.md?')) json(res, { type: 'symlink', target: 'prompt.md' });
    else if (req.url.includes('/contents/prompt.md?')) json(res, { type: 'file' });
    else json(res, { message: 'Repository tree is truncated' }, 500);
  });
  const stat = await g.statPath('link.md', 'abc');
  assert.equal(stat.isFile(), true); assert.equal(stat.isDirectory(), false);
  assert.equal(urls.length, 2); assert.ok(urls.every(url => url.includes('/contents/')));
});
