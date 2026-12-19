import test from 'node:test';import assert from 'node:assert/strict';import { classify } from '../src/cli.mjs';import { fixture } from './helpers/cli.mjs';import { renderComment,renderFindings,renderNotChangedComment,renderForkComment,fitToLimit } from '../src/render.mjs';
import { renderIssue } from '../src/issue.mjs';
export async function report(name,label='Counterfact skill'){const f=await fixture(name);return {name:label,outcome:classify({...f,stdout:typeof f.stdout==='string'?f.stdout:JSON.stringify(f.stdout)}),staleBaseline:null};}
const comment=agents=>renderComment({shortSha:'abc1234',branch:'main',agents});
test('new and fixed findings with collapsed explanations',async()=>{const body=comment([await report('pr-new-and-fixed')]);assert.match(body,/^<!-- counterfact-action -->/);assert.match(body,/Counterfact checked commit `abc1234`\./);assert.match(body,/\*\*New in this pull request\*\*\n- Approval is missing \(`skills\/counterfact\/SKILL.md`, line 7\)/);assert.match(body,/<details><summary>Explanation<\/summary>/);assert.match(body,/\*\*Fixed by this pull request\*\*\n- Two rules conflict/);assert.doesNotMatch(body,/medium|low|severity|https?:|\]\(/i);});
test('headline titles from CLI results pass unchanged through the comment and issue',async()=>{
  const pr=await fixture('pr-new-and-fixed'), daily=await fixture('daily-recorded');
  pr.stdout.findings[0].title='Your skill deletes files without approval';
  pr.stdout.fixedFindings[0].title='Your prompt gives conflicting approval rules';
  daily.stdout.findings[0].title='Your skill deletes files without approval';
  daily.stdout.findings[1].title='Your prompt gives conflicting approval rules';
  const agent=output=>({name:'Counterfact skill',outcome:classify({...output,stdout:JSON.stringify(output.stdout)}),sha:'abc123456789'});
  const bodies=[comment([agent(pr)]),renderIssue({previousBody:null,branch:'main',date:'December 18, 2026',agents:[agent(daily)]})];
  for(const body of bodies) assert.deepEqual(body.split('\n').filter(line=>line.startsWith('- ')),[
    '- Your skill deletes files without approval (`skills/counterfact/SKILL.md`, line 7)',
    '- Your prompt gives conflicting approval rules (`skills/counterfact/SKILL.md`, line 31)',
  ]);
});
test('no new findings',async()=>assert.equal(comment([await report('pr-no-new')]).match(/No new problems found/g).length,1));
test('no baseline lists all findings with the note',async()=>{const b=comment([await report('pr-no-baseline')]);assert.match(b,/`main` has no recorded/);assert.match(b,/Approval is missing/);assert.match(b,/Two rules conflict/);});
test('stale baseline names branch and SHA',async()=>{const r=await report('pr-new-and-fixed');r.staleBaseline={commit:'dead123456789'};assert.match(comment([r]),/`main` at commit `dead123`/);});
test('unavailable uses the spec sentence',async()=>assert.match(comment([await report('service-unavailable')]),/Counterfact was unavailable; this pull request was not checked\./));
test('out of runs links only to the plan page and names reset time',async()=>{const body=comment([await report('out-of-runs')]);assert.match(body,/This pull request was not checked: the account has used all its Counterfact runs for this period\. Runs are available again on January 1 at 12:00 AM Pacific\./);assert.match(body, /The account owner can upgrade on the \[plan page\]/);assert.deepEqual([...body.matchAll(/\]\((.+?)\)/g)].map(m=>m[1]),['https://app.counterfactlabs.example/plan']);});
test('daily and legacy limits have their own reasons',async()=>{assert.match(comment([await report('daily-run-limit')]),/used today's Counterfact run/);assert.match(comment([await report('legacy-daily-limit')]),/account's daily Counterfact limit was reached/);assert.doesNotMatch(comment([await report('legacy-daily-limit')]),/plan page|available again/);});
test('names, branch, file paths, and model text are inert',async()=>{const r=await report('pr-new-and-fixed','@team [x](https://y)');r.outcome.result.newFindings[0].file='bad`\n@arya.md';const b=renderComment({shortSha:'abc1234',branch:'a`@team',agents:[r]});assert.doesNotMatch(b,/@team|@arya|\]\(https/);});
test('multi-agent order and one plan link for shared refusal',async()=>{const b=comment([await report('out-of-runs','First'),await report('out-of-runs','Second')]);assert.ok(b.indexOf('### First')<b.indexOf('### Second'));assert.equal([...b.matchAll(/\]\(https/g)].length,1);});
test('oversized comments drop explanations and count them',async()=>{const r=await report('pr-new-and-fixed');r.outcome.result.newFindings=Array.from({length:400},(_,i)=>({id:String(i),title:`Finding ${i}`,file:'a.md',line:i+1,explanation:'x'.repeat(400)}));const b=comment([r]);assert.ok(b.length<=60000);assert.match(b,/\d+ more explanations were left out because this text reached GitHub's size limit\./);assert.equal((b.match(/<details>/g)||[]).length,(b.match(/<\/details>/g)||[]).length);});
test('oversized finding lines are removed after explanations',()=>{const {text,omitted}=renderFindings([{title:'x'.repeat(70000),file:null,line:null,explanation:'why'}],500);assert.ok(text.length<=500);assert.equal(omitted,1);assert.match(text,/1 more explanation was left out/);});
test('fit keeps the leading marker under a tiny budget',()=>{const b=fitToLimit(['<!-- counterfact-action -->','- '+ 'x'.repeat(500)],200);assert.ok(b.startsWith('<!-- counterfact-action -->'));assert.ok(b.length<=200);});
test('fork and not-changed comments use their own text',()=>{assert.match(renderForkComment(),/forks yet/);assert.match(renderNotChangedComment('abc1234'),/commit `abc1234` was not checked/);});
