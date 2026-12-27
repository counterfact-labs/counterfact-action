import test from 'node:test';import assert from 'node:assert/strict';import { classify } from '../src/cli.mjs';import { fixture } from './helpers/cli.mjs';import { renderComment,renderFindings,renderNotChangedComment,renderForkComment,renderNotChecked, plainNotChecked,fitToLimit } from '../src/render.mjs';
import { renderIssue } from '../src/issue.mjs';
import { copy } from '../src/copy.mjs';
import { uncheckedNotice } from '../src/render.mjs';
const discussionsHelp = 'Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions';
export async function report(name,label='Counterfact skill'){const f=await fixture(name);return {name:label,outcome:classify({...f,stdout:typeof f.stdout==='string'?f.stdout:JSON.stringify(f.stdout)}),staleBaseline:null};}
const comment=agents=>renderComment({shortSha:'abc1234',branch:'main',agents});
for (const comparison of ['compared', 'no_baseline', 'recorded', 'unchanged', 'superseded']) {
  for (const analyzedFiles of [undefined, []]) test(`incomplete ${comparison} reports never claim a clean or empty analysis, analyzed files: ${JSON.stringify(analyzedFiles)}`, async () => {
    const agent = await report('pr-no-new', 'A');
    Object.assign(agent.outcome.result, { comparison, findings: [], analysisComplete: false, warnings: ['The structural pass failed; no structural proposals this time.'], analyzedFiles });
    agent.sha = 'abc1234';
    const bodies = [comment([agent])];
    if (comparison !== 'superseded') bodies.push(renderIssue({ previousBody: null, branch: 'main', date: 'December 27, 2026', agents: [agent] }));
    for (const body of bodies) {
      assert.match(body, /Analysis incomplete\./);
      assert.match(body, /The structural pass failed; no structural proposals this time\./);
      assert.doesNotMatch(body, /No (?:new )?(?:problems|findings)|no files to check/i);
      assert.doesNotMatch(body, /this list shows every finding|Fixed by this pull request/);
      assert.equal(body.split(discussionsHelp).length - 1, 1);
    }
  });
}

test('incomplete reports keep available findings and make CLI warnings inert', async () => {
  const agent = await report('pr-new-and-fixed', 'A');
  Object.assign(agent.outcome.result, { analysisComplete: false, warnings: ['Failed [check](https://evil.test) @team <details>'] });
  const pr = comment([agent]);
  assert.doesNotMatch(pr, /Fixed by this pull request|Two rules conflict/);
  agent.outcome.result.comparison = 'recorded'; agent.sha = 'abc1234';
  const issue = renderIssue({ previousBody: null, branch: 'main', date: 'December 27, 2026', agents: [agent] });
  for (const body of [pr, issue]) {
    assert.match(body, /Analysis incomplete\./);
    assert.match(body, /Approval is missing/);
    assert.doesNotMatch(body, /@team|\]\(https:\/\/evil|<details>$/m);
  }
});

test('incomplete reports explain a spending limit even without CLI warnings', async () => {
  const agent = await report('pr-no-new', 'A');
  Object.assign(agent.outcome.result, { analysisComplete: false, warnings: [], limitReached: true });
  const pr = comment([agent]);
  agent.outcome.result.comparison = 'recorded'; agent.sha = 'abc1234';
  for (const body of [pr, renderIssue({ previousBody: null, branch: 'main', date: 'December 27, 2026', agents: [agent] })]) {
    assert.match(body, /Analysis incomplete\./);
    assert.match(body, /Some checks were skipped to keep this analysis within its spending limit\./);
    assert.doesNotMatch(body, /No (?:new )?problems found/);
  }
});

for (const fixtureName of ['service-unavailable', 'run-capacity', 'remote-required', 'out-of-runs', 'daily-run-limit']) {
  for (const failurePosts of [true, false]) for (const oncePerPeriod of [true, false]) test(`${fixtureName}: failure rendering ignores completeness, failure posts: ${failurePosts}, period notices: ${oncePerPeriod}`, async () => {
    const agent = await report(fixtureName, 'A'); agent.sha = 'abc1234';
    if (fixtureName === 'run-capacity') agent.outcome.capacityNotice = 'Counterfact will retry automatically.';
    const render = () => [renderComment({ shortSha: 'abc1234', branch: 'main', agents: [agent], failurePosts, oncePerPeriod }),
      renderIssue({ previousBody: null, branch: 'main', date: 'December 27, 2026', agents: [agent], failurePosts, oncePerPeriod }), uncheckedNotice([agent], failurePosts)];
    const previous = render();
    Object.assign(agent.outcome, { analysisComplete: false, warnings: ['A pass failed.'] });
    assert.deepEqual(render(), previous);
  });
}

for (const fixture of ['service-unavailable', 'service-unreachable', 'run-capacity', 'garbage', 'done-without-ci', 'input-empty-token']) {
  test(`${fixture}: the failure comment ends with the Discussions sentence once`, async () => {
    const body = comment([await report(fixture)]);
    assert.ok(body.endsWith(discussionsHelp), body);
    assert.equal(body.split(discussionsHelp).length - 1, 1);
  });
}
test('a timed-out analysis comment ends with the Discussions sentence once', () => {
  const outcome = classify({ exitCode: null, stdout: '', timedOut: true });
  const body = comment([{ name: 'A', outcome }]);
  assert.ok(body.endsWith(discussionsHelp), body);
  assert.equal(body.split(discussionsHelp).length - 1, 1);
});
for (const fixture of ['pr-new-and-fixed', 'pr-no-new', 'pr-no-baseline', 'out-of-runs', 'daily-run-limit', 'legacy-daily-limit']) {
  for (const oncePerPeriod of [true, false]) test(`${fixture}, oncePerPeriod=${oncePerPeriod}: no Discussions sentence`, async () => {
    const body = renderComment({ shortSha: 'abc1234', branch: 'main', agents: [await report(fixture)], oncePerPeriod });
    assert.ok(!body.includes(discussionsHelp));
  });
}
for (const fixture of ['daily-recorded', 'daily-recorded-clean', 'out-of-runs', 'daily-run-limit']) {
  test(`${fixture}: daily findings, success, and plan limits have no Discussions sentence`, async () => {
    const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 26, 2026', agents: [{ ...await report(fixture), sha: 'abc1234' }] });
    assert.ok(!body.includes(discussionsHelp));
  });
}
test('a first daily outage includes its reason and Discussions without claiming previous findings', async () => {
  const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 26, 2026', agents: [await report('service-unavailable')] });
  assert.ok(body.endsWith(discussionsHelp), body);
  assert.match(body, /console\\_unavailable/);
  assert.doesNotMatch(body, /findings below/);
  assert.equal(body.split(discussionsHelp).length - 1, 1);
});

test('an unreadable completed result retains CLI diagnostics in every report', () => {
  const diagnostic = 'Saved analysis but result API returned HTTP 502';
  const outcome = classify({ exitCode: 0, stdout: JSON.stringify({ schemaVersion: 1, status: 'done', error: null }), stderr: diagnostic });
  const agents = [{ name: 'A', outcome }];
  for (const body of [comment(agents), renderIssue({ previousBody: null, branch: 'main', date: 'December 27, 2026', agents }), uncheckedNotice(agents)]) {
    assert.ok(body.includes(diagnostic));
    assert.match(body, /Counterfact analyzed/);
    assert.equal(body.split(discussionsHelp).length - 1, 1);
  }
});
for (const kind of ['outage', 'unreadable', 'deadline', 'input']) test(`${kind}: earlier-results notice keeps the approved URL intact and untrusted text inert`, () => {
  const name = '@team [x](https://evil.test)';
  const outcome = kind === 'input' ? { kind: 'input', message: 'bad [link](https://evil.test)' }
    : { kind: 'service', message: kind === 'deadline' ? copy.runTimeLimit(name) : 'bad [link](https://evil.test)', ...(kind === 'unreadable' ? { unreadableField: 'findings' } : {}) };
  const notice = uncheckedNotice([{ name, outcome }]);
  assert.equal(notice.split(discussionsHelp).length - 1, 1, notice);
  assert.ok(notice.includes(discussionsHelp + '\n\nThe findings below'));
  assert.doesNotMatch(notice, /@team|\]\(https:\/\/evil/);
});
const highFinding = {
  id: 'return-window', severity: 'high',
  title: 'Fern can tell customers their return window is 30 days when it is 45.',
  file: 'agents/add-and-fix/system_prompt.md', line: 13,
  ifLeft: 'customers with valid returns are turned away.',
  explanation: 'The prompt says 30 days. The policy allows 45 days.',
};
const highBlock = '**High** · Fern can tell customers their return window is 30 days when it is 45.\\\n' +
  '`agents/add-and-fix/system_prompt.md`, line 13\\\n' +
  'If left: customers with valid returns are turned away.\n\n' +
  '<details><summary>Why</summary>\n\nThe prompt says 30 days. The policy allows 45 days.\n\n</details>';
test('a High finding shows its location, consequence, and collapsed reason', () => {
  assert.deepEqual(renderFindings([highFinding]), { text: highBlock, omitted: 0 });
});
test('an older finding without severity, file, or consequence is an unlabeled block', () => {
  assert.equal(renderFindings([{ title: 'A rule is missing.', file: null, line: 9, explanation: 'Add a rule.' }]).text,
    'A rule is missing.\n\n<details><summary>Why</summary>\n\nAdd a rule.\n\n</details>');
});
for (const severity of [undefined, null, 'unknown', 'HIGH', '']) test(`unrecognized severity has no label: ${severity}`, () => {
  assert.equal(renderFindings([{ title: 'A rule is missing.', severity }]).text, 'A rule is missing.');
});
for (const ifLeft of [undefined, null, '']) test(`an absent or empty consequence adds no line: ${ifLeft}`, () => {
  assert.equal(renderFindings([{ title: 'A rule is missing.', file: 'a.md', line: null, ifLeft }]).text,
    'A rule is missing.\\\n`a.md`');
});
test('an empty file path adds no location line, and line zero is retained', () => {
  assert.equal(renderFindings([{ title: 'A rule is missing.', file: '', line: 0 }]).text, 'A rule is missing.');
  assert.equal(renderFindings([{ title: 'A rule is missing.', file: 'a.md', line: 0 }]).text,
    'A rule is missing.\\\n`a.md`, line 0');
});
test('finding titles, paths, consequences, and multiline reasons remain inert', () => {
  assert.equal(renderFindings([{
    severity: 'critical', title: '@team *Title*\nNext', file: 'bad`\n@team.md', line: null,
    ifLeft: '@team [click](https://evil.test)\n<details>', explanation: 'First\nSecond <details>',
  }]).text, '**High** · @\u2060team \\*Title\\*  Next\\\n' +
    "`bad' @\u2060team.md`\\\n" +
    'If left: @\u2060team \\[click\\]\\(https:\u2060//evil.test\\)  &lt;details&gt;\n\n' +
    '<details><summary>Why</summary>\n\nFirst\n\nSecond &lt;details&gt;\n\n</details>');
});
const unsortedFindings = [
  { title: 'Unknown first', severity: 'unknown' },
  { title: 'Low first', severity: 'low' },
  { title: 'Medium first', severity: 'medium' },
  { title: 'High first', severity: 'high' },
  { title: 'Unknown second', severity: null },
  { title: 'Critical second', severity: 'critical' },
  { title: 'Medium second', severity: 'medium' },
  { title: 'Low second', severity: 'low' },
  { title: 'Unknown third' },
];
const sortedBlocks = '**High** · High first\n\n**High** · Critical second\n\n' +
  '**Medium** · Medium first\n\n**Medium** · Medium second\n\n' +
  '**Low** · Low first\n\n**Low** · Low second\n\nUnknown first\n\nUnknown second\n\nUnknown third';
test('priorities sort High, Medium, Low, then unlabeled with stable ties', () => {
  const original = structuredClone(unsortedFindings);
  assert.equal(renderFindings(unsortedFindings).text, sortedBlocks);
  assert.deepEqual(unsortedFindings, original);
});
for (const kind of ['new', 'fixed', 'no baseline', 'issue']) test(`${kind} findings use the same stable priority order`, () => {
  const agent = { name: 'Fern', sha: 'abc1234', outcome: { kind: 'ok', result: {
    comparison: kind === 'issue' ? 'recorded' : kind === 'no baseline' ? 'no_baseline' : 'compared',
    findings: unsortedFindings, newFindings: kind === 'new' ? unsortedFindings : [],
    fixedFindings: kind === 'fixed' ? unsortedFindings : [],
  } } };
  const body = kind === 'issue' ? renderIssue({ previousBody: null, branch: 'main', date: 'December 21, 2026', agents: [agent] }) : comment([agent]);
  const heading = kind === 'new' ? '**New in this pull request**' : kind === 'fixed' ? '**Fixed by this pull request**' : '**Findings**';
  assert.ok(body.includes(heading + '\n\n' + sortedBlocks));
});
test('the PR New and Fixed sections render exact finding blocks', async () => {
  const agent = await report('pr-new-and-fixed', 'Fern');
  agent.outcome.result.newFindings = [highFinding];
  agent.outcome.result.fixedFindings = [{ title: 'The old rule is gone.', file: null, explanation: null }];
  assert.equal(comment([agent]), '<!-- counterfact-action -->\n\n## Counterfact\n\n' +
    'Counterfact checked commit `abc1234`.\n\n### Fern\n\n' +
    '**New in this pull request**\n\n' + highBlock + '\n\n**Fixed by this pull request**\n\nThe old rule is gone.');
});
test('the no-baseline Findings section renders an exact finding block', async () => {
  const agent = await report('pr-no-baseline', 'Fern');
  agent.outcome.result.findings = [highFinding];
  assert.equal(comment([agent]), '<!-- counterfact-action -->\n\n## Counterfact\n\n' +
    'Counterfact checked commit `abc1234`.\n\n### Fern\n\n' +
    "`main` has no recorded CI check for this agent yet, so this list shows every finding in this pull request's version of the agent's files. " +
    'Comparisons with `main` start after its first CI check, and a Counterfact CLI analysis of `main` does not count as one.\n\n' +
    '**Findings**\n\n' + highBlock);
});
test('the daily issue section renders an exact finding block', async () => {
  const agent = await report('daily-recorded', 'Fern');
  agent.sha = 'abc1234';
  agent.outcome.result.findings = [highFinding];
  assert.equal(renderIssue({ previousBody: null, branch: 'main', date: 'December 21, 2026', agents: [agent] }),
    '<!-- counterfact-action:issue -->\n\n' +
    "Counterfact checks `main` once a day when an agent's files have changed. This issue lists the latest findings for each agent in counterfact.yml.\n\n" +
    '<!-- counterfact-agent:RmVybg -->\n### Fern\n\nCounterfact checked commit `abc1234` on December 21, 2026.\n\n' +
    '**Findings**\n\n' + highBlock + '\n<!-- /counterfact-agent -->');
});
const planLink = ' [Choose a plan](https://app.counterfactlabs.example/plan).';
for (const oncePerPeriod of [true, false]) for (const kind of ['issue', 'requested reply']) {
  const renderRefusal = agents => kind === 'issue'
    ? renderIssue({ previousBody: null, branch: 'main', date: 'December 18, 2026', agents, oncePerPeriod })
    : renderComment({ shortSha: 'abc1234', branch: 'main', agents, oncePerPeriod });
  test(`${kind}, oncePerPeriod=${oncePerPeriod}: each plan URL is linked once`, async () => {
    const body = renderRefusal([await report('out-of-runs', 'A'), await report('out-of-runs', 'B')]);
    assert.ok(body.includes(planLink));
    assert.equal(body.split('https://app.counterfactlabs.example/plan').length - 1, 1);
    assert.doesNotMatch(body, /https:\u2060\/\//);
  });
  for (const planUrl of [undefined, null, 'http://console.example/plan', 'javascript:alert(1)']) test(`${kind}, oncePerPeriod=${oncePerPeriod}: no link for ${planUrl}`, async () => {
    const agent = await report('out-of-runs');
    agent.outcome.planUrl = planUrl;
    assert.doesNotMatch(renderRefusal([agent]), /\[choose a plan\]|\]\(/);
  });
  test(`${kind}, oncePerPeriod=${oncePerPeriod}: plan URL delimiters are encoded`, async () => {
    const agent = await report('out-of-runs');
    agent.outcome.planUrl = 'https://console.example/plan(foo)<bar>?q="quote\'&next=\\path';
    const body = renderRefusal([agent]);
    assert.ok(body.includes('[Choose a plan](https://console.example/plan%28foo%29%3Cbar%3E?q=%22quote%27&next=%5Cpath)'));
    assert.equal((body.match(/\]\(/g) ?? []).length, 1);
  });
}
for (const kind of ['issue', 'requested reply']) test(`${kind}: a plan URL in the server message has no inert duplicate`, async () => {
  const agent = await report('out-of-runs');
  agent.outcome.message += ' ' + agent.outcome.planUrl;
  const body = kind === 'issue'
    ? renderIssue({ previousBody: null, branch: 'main', date: 'December 18, 2026', agents: [agent] })
    : comment([agent]);
  assert.ok(body.includes(planLink));
  assert.equal(body.split('app.counterfactlabs.example/plan').length - 1, 1);
  assert.doesNotMatch(body, /https:\u2060\/\//);
});
for (const rawUrl of ['https://console.example', 'https://CONSOLE.example/', 'https://console.example/.']) test(`a normalized plan URL replaces its plain server copy: ${rawUrl}`, () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message: `This allowance is exhausted. ${rawUrl}`, planUrl: rawUrl } }) });
  assert.equal(renderNotChecked(outcome, 'Skipped: '), 'Skipped: this allowance is exhausted. [Choose a plan](https://console.example/).');
});
for (const otherUrl of ['https://console.example/plans/help', 'https://console.example/plan?help=true']) test(`a distinct message URL stays intact: ${otherUrl}`, () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message: `This allowance is exhausted. Help: ${otherUrl}`, planUrl: 'https://console.example/plan' } }) });
  const body = renderNotChecked(outcome, 'Skipped: ');
  assert.ok(body.includes(otherUrl.replace('://', ':\u2060//')));
  assert.ok(body.includes('[Choose a plan](https://console.example/plan)'));
});
test('a plan URL followed by sentence punctuation has no inert duplicate', () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message: 'This allowance is exhausted. Choose a plan at https://CONSOLE.example/plan. Runs resume tomorrow.', planUrl: 'https://console.example/plan' } }) });
  const body = renderNotChecked(outcome, 'Skipped: ');
  assert.equal(body.split('console.example/plan').length - 1, 1);
  assert.doesNotMatch(body, /https:\u2060\/\//);
  assert.match(body, /Runs resume tomorrow\./);
});
for (const [message, planUrl, link] of [
  ['(https://console.example/plan).', 'https://console.example/plan', '[Choose a plan](https://console.example/plan)'],
  ['<https://console.example/plan>.', 'https://console.example/plan', '[Choose a plan](https://console.example/plan)'],
  ['[Choose a plan](https://console.example/plan).', 'https://console.example/plan', '[Choose a plan](https://console.example/plan)'],
  ['(https://console.example/plan(foo)).', 'https://console.example/plan(foo)', '[Choose a plan](https://console.example/plan%28foo%29)'],
]) test(`a wrapped plan URL has no inert duplicate: ${message}`, () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message: 'This allowance is exhausted. ' + message, planUrl } }) });
  const body = renderNotChecked(outcome, 'Skipped: ');
  assert.ok(body.includes(link));
  assert.equal(body.split('console.example/plan').length - 1, 1);
  assert.doesNotMatch(body, /https:\u2060\/\//);
});
test('new and fixed findings with collapsed explanations',async()=>{const body=comment([await report('pr-new-and-fixed')]);assert.match(body,/^<!-- counterfact-action -->/);assert.match(body,/Counterfact checked commit `abc1234`\./);assert.ok(body.includes('**New in this pull request**\n\n**Medium** · Approval is missing\\\n`skills/counterfact/SKILL.md`, line 7'));assert.match(body,/<details><summary>Why<\/summary>/);assert.ok(body.includes('**Fixed by this pull request**\n\n**Low** · Two rules conflict'));assert.doesNotMatch(body,/severity|https?:|\]\(/i);});
test('headline titles from CLI results pass unchanged through the comment and issue',async()=>{
  const pr=await fixture('pr-new-and-fixed'), daily=await fixture('daily-recorded');
  pr.stdout.findings[0].title='Your skill deletes files without approval';
  pr.stdout.fixedFindings[0].title='Your prompt gives conflicting approval rules';
  daily.stdout.findings[0].title='Your skill deletes files without approval';
  daily.stdout.findings[1].title='Your prompt gives conflicting approval rules';
  const agent=output=>({name:'Counterfact skill',outcome:classify({...output,stdout:JSON.stringify(output.stdout)}),sha:'abc123456789'});
  const bodies=[comment([agent(pr)]),renderIssue({previousBody:null,branch:'main',date:'December 18, 2026',agents:[agent(daily)]})];
  for(const body of bodies) assert.deepEqual(body.split('\n').filter(line=>/^\*\*(Medium|Low)\*\* · /.test(line)),[
    '**Medium** · Your skill deletes files without approval\\',
    '**Low** · Your prompt gives conflicting approval rules\\',
  ]);
});
test('no new findings',async()=>assert.equal(comment([await report('pr-no-new')]).match(/No new problems found/g).length,1));
test('no baseline lists all findings with the note',async()=>{const b=comment([await report('pr-no-baseline')]);assert.match(b,/`main` has no recorded CI check/);assert.match(b,/Approval is missing/);assert.match(b,/Two rules conflict/);});
test('stale baseline names branch and SHA',async()=>{const r=await report('pr-new-and-fixed');r.staleBaseline={commit:'dead123456789'};assert.match(comment([r]),/`main` at commit `dead123`/);});
test('unavailable reports the agent and the CLI reason',async()=>{const body=comment([await report('service-unavailable')]);assert.match(body,/The check for Counterfact skill could not finish because the CLI reported a service error\./);assert.match(body,/console\\_unavailable/);});
test('missing monthly message uses the fallback and one Pacific reset sentence', async () => {
  const output = await fixture('out-of-runs');
  delete output.stdout.error.message;
  const outcome = classify({ ...output, stdout: JSON.stringify(output.stdout) });
  assert.equal(renderNotChecked(outcome, "The daily check didn't run: "), "The daily check didn't run: the account has used all its Counterfact runs for this period. Runs are available again on January 1 at 12:00 AM Pacific." + planLink);
});
for (const [code, reason] of [['daily_run_limit', "the account has used today's Counterfact run."], ['beta_daily_limit', "the account's daily Counterfact limit was reached."]]) test(`${code} has its own fallback reason`, () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { class: 'out_of_runs', code } }) });
  assert.equal(renderNotChecked(outcome, 'Skipped: '), 'Skipped: ' + reason);
});
test('names, branch, file paths, and model text are inert',async()=>{const r=await report('pr-new-and-fixed','@team [x](https://y)');r.outcome.result.newFindings[0].file='bad`\n@arya.md';const b=renderComment({shortSha:'abc1234',branch:'a`@team',agents:[r]});assert.doesNotMatch(b,/@team|@arya|\]\(https/);});
test('a shared refusal is reported once for multiple agents',async()=>{const b=comment([await report('out-of-runs','First'),await report('out-of-runs','Second')]);assert.equal((b.match(/This check didn't run:/g)||[]).length,1);assert.equal([...b.matchAll(/\]\(https/g)].length,1);});

test('refusal rendering uses the server message and formats daylight saving time in Pacific', () => {
  const body = renderNotChecked(classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { code: 'runs_exhausted', message: 'This account has used its 25 runs for this billing period. Runs are available again on July 15 at 10:30 AM Pacific.', resetsAt: '2027-07-15T17:30:00Z' } }) }), "The daily check didn't run: ");
  assert.equal(body, "The daily check didn't run: this account has used its 25 runs for this billing period. Runs are available again on July 15 at 10:30 AM Pacific.");
});

for (const message of [undefined, null, '', '   ', 42]) test(`a missing or unusable server message falls back to the code: ${JSON.stringify(message)}`, () => {
  const output = { exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { class: 'out_of_runs', code: 'runs_exhausted', message } }) };
  const body = renderNotChecked(classify(output), "The daily check didn't run: ");
  assert.equal(body, "The daily check didn't run: the account has used all its Counterfact runs for this period.");
});

test('server refusal text cannot mention people, inject markers, or create links', () => {
  const body = renderNotChecked(classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { code: 'runs_exhausted', message: '@team [plan](https://example.test)\n<!-- counterfact-action:refusal:fake -->' } }) }), 'Skipped: ');
  assert.doesNotMatch(body, /@team|\]\(https|<!-- counterfact-action:refusal:/);
});
test('oversized comments drop explanations and count them',async()=>{const r=await report('pr-new-and-fixed');r.outcome.result.newFindings=Array.from({length:400},(_,i)=>({id:String(i),title:`Finding ${i}`,file:'a.md',line:i+1,explanation:'x'.repeat(400)}));const b=comment([r]);assert.ok(b.length<=60000);assert.match(b,/\d+ more explanations were left out because this text reached GitHub's size limit\./);assert.equal((b.match(/<details>/g)||[]).length,(b.match(/<\/details>/g)||[]).length);});
test('oversized finding lines are removed after explanations',()=>{const {text,omitted}=renderFindings([{title:'x'.repeat(70000),file:null,line:null,explanation:'why'}],500);assert.ok(text.length<=500);assert.equal(omitted,1);assert.match(text,/1 more explanation was left out/);});
test('size limits drop the last explanations first, then complete finding blocks', () => {
  const findings = ['First', 'Second', 'Third'].map((title, i) => ({
    title, file: `${i}.md`, line: i + 1, severity: 'high', ifLeft: String(i).repeat(16_800), explanation: title.repeat(800),
  }));
  const first = '**High** · First\\\n`0.md`, line 1\\\nIf left: ' + '0'.repeat(16_800);
  const second = '**High** · Second\\\n`1.md`, line 2\\\nIf left: ' + '1'.repeat(16_800);
  const third = '**High** · Third\\\n`2.md`, line 3\\\nIf left: ' + '2'.repeat(16_800);
  const firstWhy = '\n\n<details><summary>Why</summary>\n\n' + 'First'.repeat(800) + '\n\n</details>';
  const secondWhy = '\n\n<details><summary>Why</summary>\n\n' + 'Second'.repeat(800) + '\n\n</details>';
  const full = renderFindings(findings, Infinity).text;
  assert.ok(full.length > 60_000);
  const trimmed = renderFindings(findings);
  assert.equal(trimmed.omitted, 1);
  assert.equal(trimmed.text, first + firstWhy + '\n\n' + second + secondWhy + '\n\n' + third +
    "\n\n1 more explanation was left out because this text reached GitHub's size limit.");
  const smaller = renderFindings(findings, 30_000);
  assert.equal(smaller.omitted, 3);
  assert.equal(smaller.text.trimEnd(), first +
    "\n\n3 more explanations were left out because this text reached GitHub's size limit.");
  assert.equal(fitToLimit(['<!-- counterfact-action -->', '**New in this pull request**\n\n' + full], 30_000),
    '<!-- counterfact-action -->\n\n**New in this pull request**\n\n' + first +
    "\n\n3 more explanations were left out because this text reached GitHub's size limit.");
});
test('size trimming treats unlabeled title-only findings as complete blocks', () => {
  const findings = [{ title: 'First' }, { title: 'x'.repeat(60_000) }];
  assert.equal(renderFindings(findings).text,
    "First\n\n1 more explanation was left out because this text reached GitHub's size limit.");
});
test('issue trimming preserves whole finding blocks and paired agent markers', async () => {
  const agent = await report('daily-recorded', 'Fern');
  agent.sha = 'abc1234';
  agent.outcome.result.findings = [highFinding, { title: 'Too large', file: 'large.md', line: 1, ifLeft: 'x'.repeat(60_000), explanation: 'Last reason' }];
  const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 21, 2026', agents: [agent] });
  assert.ok(body.length <= 60_000);
  assert.ok(body.includes(highBlock.split('\n\n<details>')[0]));
  assert.doesNotMatch(body, /Too large|large\.md|Last reason|<details>/);
  assert.match(body, /2 more explanations were left out/);
  assert.equal((body.match(/<!-- counterfact-agent:/g) ?? []).length, 1);
  assert.equal((body.match(/<!-- \/counterfact-agent -->/g) ?? []).length, 1);
});
test('fitting a complete comment trims every list and preserves surrounding report text', () => {
  const before = '<!-- counterfact-action -->\n\n## Counterfact\n\nCounterfact checked commit `abc1234`.\n\n### Fern\n\n**New in this pull request**\n\n';
  const newBlock = '**High** · New problem\\\n`new.md`, line 1\\\nIf left: Customers lose time.';
  const between = '\n\n**Fixed by this pull request**\n\n';
  const fixedBlock = 'Fixed problem\\\n`old.md`, line 2';
  const after = '\n\nThis comparison uses the findings recorded for `main` at commit `abc1234`. ' +
    "The agent's files on `main` changed after that commit, so some findings listed as new or fixed may come from those later changes.\n\n" +
    '### Spruce\n\n`main` has no recorded Counterfact check for this agent yet.\n\n**Findings**\n\n';
  const why = '\n\n<details><summary>Why</summary>\n\n' + 'x'.repeat(61_000) + '\n\n</details>';
  const full = before + newBlock + why + between + fixedBlock + why + after + 'An unlabeled problem' + why;
  assert.equal(fitToLimit([full], 2000), before + newBlock + between + fixedBlock + after + 'An unlabeled problem' +
    "\n\n3 more explanations were left out because this text reached GitHub's size limit.");
});
test('trimming excess agent sections retains the omitted-explanations notice', () => {
  const agents = Array.from({ length: 250 }, (_, i) => ({
    name: String(i).padEnd(190, 'a'), sha: 'abc1234',
    outcome: { kind: 'ok', result: { comparison: 'recorded', findings: i ? [] : [{
      title: 'First problem', severity: 'high', file: null, explanation: 'x'.repeat(61_000),
    }] } },
  }));
  const body = renderIssue({ previousBody: null, branch: 'main', date: 'December 21, 2026', agents });
  assert.ok(body.length <= 60_000);
  assert.doesNotMatch(body, /First problem|<details>/);
  assert.equal((body.match(/1 more explanation was left out because this text reached GitHub's size limit\./g) ?? []).length, 1);
  assert.equal((body.match(/<!-- counterfact-agent:/g) ?? []).length, (body.match(/<!-- \/counterfact-agent -->/g) ?? []).length);
});
test('fit keeps the leading marker under a tiny budget',()=>{const b=fitToLimit(['<!-- counterfact-action -->','- '+ 'x'.repeat(500)],200);assert.ok(b.startsWith('<!-- counterfact-action -->'));assert.ok(b.length<=200);});
test('fork and not-changed comments use their own text',()=>{assert.match(renderForkComment(),/forks yet/);assert.match(renderNotChangedComment('abc1234'),/commit `abc1234` was not checked/);});

for (const [name, sentence] of [
  ['out-of-runs', "This check didn't run: this account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific."],
  ['out-of-runs-old-server', "This check didn't run: this account has used its 3 runs for this month. Runs are available again on Jan 1."],
]) test(`${name} owns its reset sentence and has no broken plan URL`, async () => {
  const body = comment([await report(name)]);
  assert.equal(body, '<!-- counterfact-action -->\n\n## Counterfact\n\n' + sentence + planLink);
});

test('a server message without a reset sentence is kept as supplied', () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message: 'This account has used its 30 runs for this billing period.', resetsAt: '2027-07-15T17:30:00Z' } }) });
  assert.equal(renderNotChecked(outcome, "The daily check didn't run: "), "The daily check didn't run: this account has used its 30 runs for this billing period.");
});

test('a partly checked PR names the refused agents beside the notice', async () => {
  const body = comment([await report('pr-new-and-fixed', 'A'), await report('out-of-runs', 'B'), await report('out-of-runs', 'C')]);
  assert.match(body, /Counterfact checked commit/);
  assert.match(body, /### A\n\n\*\*New in this pull request\*\*/);
  assert.match(body, /### B\n\n### C\n\nThis check didn't run: this account/);
  assert.doesNotMatch(body, /This pull request was not checked/);
});

test('a PR with an outage names refused agents under their own headings', async () => {
  const body = comment([await report('service-unavailable', 'A'), await report('out-of-runs', 'B')]);
  assert.ok(body.includes('### A\n\nThe check for A could not finish because the CLI reported a service error.\n\nconsole\\_unavailable ' + discussionsHelp + '\n\n### B\n\n'));
});
for (const [message, expected] of [
  ["This account has used today's run, and the Free plan includes 1 run a day. Runs are available again tomorrow, January 21, at 12:00 AM Pacific. To keep analyzing today, choose a plan. Choose a plan: https://console.example/plan",
    "Skipped: this account has used today's run, and the Free plan includes 1 run a day. Runs are available again tomorrow, January 21, at 12:00 AM Pacific. To keep analyzing today, [choose a plan](https://console.example/plan)."],
  ['This allowance is exhausted. (https://console.example/plan).', 'Skipped: this allowance is exhausted. [Choose a plan](https://console.example/plan).'],
  ['This allowance is exhausted. <https://console.example/plan>.', 'Skipped: this allowance is exhausted. [Choose a plan](https://console.example/plan).'],
  ['This allowance is exhausted. [choose a plan](https://console.example/plan).', 'Skipped: this allowance is exhausted. [Choose a plan](https://console.example/plan).'],
  ['This allowance is exhausted. Choose a plan at https://console.example/plan. Runs resume tomorrow.', 'Skipped: this allowance is exhausted. [Choose a plan](https://console.example/plan). Runs resume tomorrow.'],
]) test(`the removed plan URL leaves no empty label or delimiters: ${message.slice(-60)}`, () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message, planUrl: 'https://console.example/plan' } }) });
  assert.equal(renderNotChecked(outcome, 'Skipped: '), expected);
});

const filesBlock = '<details><summary>Files analyzed (3)</summary>\n\n' +
  '`prompt.md`\n`tools.py`\n`config.json`\n\nNot analyzed:\n\n' +
  '`big.md`: too large\n`key.env`: contains a secret\n\n</details>';
const simpleComment = '<!-- counterfact-action -->\n\n## Counterfact\n\nCounterfact checked commit `abc1234`.\n\n### Fern\n\n';
const withFiles = (comparison = 'compared') => ({ name: 'Fern', sha: 'abc1234', outcome: { kind: 'ok', result: {
  comparison, findings: [], newFindings: [], fixedFindings: [], baseline: null,
  analyzedFiles: ['prompt.md', 'tools.py', 'config.json'],
  omittedFiles: [{ path: 'big.md', reason: 'too-large' }, { path: 'key.env', reason: 'secret' }],
} } });

test('a PR agent lists three analyzed and two omitted files after findings', () => {
  assert.equal(comment([withFiles()]), simpleComment + "No new problems found in the agent's files.\n\n" + filesBlock);
});

test('an older PR result with neither file field renders no files block', () => {
  const agent = withFiles();
  delete agent.outcome.result.analyzedFiles;
  delete agent.outcome.result.omittedFiles;
  assert.equal(comment([agent]), simpleComment + "No new problems found in the agent's files.");
});

test('omission reasons use the approved wording and unknown reasons are unavailable', () => {
  const agent = withFiles();
  agent.outcome.result.analyzedFiles = ['prompt.md'];
  agent.outcome.result.omittedFiles = [
    { path: 'a.md', reason: 'not-part-of-agent' }, { path: 'b.md', reason: 'over-budget' },
    { path: 'c.md', reason: 'unavailable' }, { path: 'd.md', reason: 'future-reason' },
  ];
  assert.equal(comment([agent]), simpleComment + "No new problems found in the agent's files.\n\n" +
    '<details><summary>Files analyzed (1)</summary>\n\n`prompt.md`\n\nNot analyzed:\n\n' +
    '`a.md`: not part of this agent\n`b.md`: over the size budget\n`c.md`: unavailable\n`d.md`: unavailable\n\n</details>');
});

test('absent analyzedFiles has no analyzed block and absent omittedFiles has no omission heading', () => {
  const agent = withFiles();
  delete agent.outcome.result.analyzedFiles;
  assert.equal(comment([agent]), simpleComment + "No new problems found in the agent's files.\n\nNot analyzed:\n\n`big.md`: too large\n`key.env`: contains a secret");
  agent.outcome.result.analyzedFiles = ['prompt.md'];
  delete agent.outcome.result.omittedFiles;
  assert.equal(comment([agent]), simpleComment + "No new problems found in the agent's files.\n\n" +
    '<details><summary>Files analyzed (1)</summary>\n\n`prompt.md`\n\n</details>');
});

test('empty omittedFiles adds no omission heading', () => {
  const agent = withFiles();
  agent.outcome.result.omittedFiles = [];
  assert.equal(comment([agent]), simpleComment + "No new problems found in the agent's files.\n\n" +
    '<details><summary>Files analyzed (3)</summary>\n\n`prompt.md`\n`tools.py`\n`config.json`\n\n</details>');
});

test('reported file paths cannot inject mentions, headings, or HTML', () => {
  const agent = withFiles();
  agent.outcome.result.analyzedFiles = ['bad`\n@team.md', '<details>/prompt.md'];
  agent.outcome.result.omittedFiles = [{ path: 'bad`\n@team.env', reason: 'secret' }];
  assert.equal(comment([agent]), simpleComment + "No new problems found in the agent's files.\n\n" +
    '<details><summary>Files analyzed (2)</summary>\n\n' +
    "`bad' @\u2060team.md`\n`<details>/prompt.md`\n\nNot analyzed:\n\n`bad' @\u2060team.env`: contains a secret\n\n</details>");
});

test('the files block is dropped before any finding explanation under a size limit', () => {
  const agent = withFiles();
  agent.outcome.result.newFindings = [{ title: 'A rule is missing.', explanation: 'Keep this explanation.' }];
  const expected = simpleComment + 'A rule is missing.\n\n<details><summary>Why</summary>\n\nKeep this explanation.\n\n</details>';
  const withHeading = expected.replace('A rule is missing.', '**New in this pull request**\n\nA rule is missing.');
  assert.equal(renderComment({ shortSha: 'abc1234', branch: 'main', agents: [agent], limit: withHeading.length }), withHeading);
  assert.equal(fitToLimit([comment([agent])], withHeading.length), withHeading);
});

test('file-only omissions are dropped before finding explanations under a size limit', () => {
  const agent = withFiles();
  delete agent.outcome.result.analyzedFiles;
  agent.outcome.result.newFindings = [{ title: 'A rule is missing.', explanation: 'Keep this explanation.' }];
  const expected = simpleComment + '**New in this pull request**\n\nA rule is missing.\n\n<details><summary>Why</summary>\n\nKeep this explanation.\n\n</details>';
  assert.equal(renderComment({ shortSha: 'abc1234', branch: 'main', agents: [agent], limit: expected.length }), expected);
});

test('no selected files reports no files to check and every unrelated folder file', () => {
  const agent = withFiles();
  agent.outcome.result.analyzedFiles = [];
  agent.outcome.result.omittedFiles = [{ path: 'unrelated.md', reason: 'not-part-of-agent' }];
  assert.equal(comment([agent]), simpleComment + 'This agent has no files to check.\n\n' +
    '<details><summary>Files analyzed (0)</summary>\n\nNot analyzed:\n\n`unrelated.md`: not part of this agent\n\n</details>');
});

test('an empty agent and a refused agent each keep their own heading', async () => {
  const body = comment([{ name: 'Empty', outcome: { kind: 'empty' } }, await report('out-of-runs', 'Refused')]);
  assert.match(body, /### Empty\n\nThis agent has no files to check\.\n\n### Refused\n\nThis check didn't run:/);
});

test('a refused agent keeps its own heading when another agent had an input error', async () => {
  const body = comment([await report('input-empty-token', 'A'), await report('out-of-runs', 'B')]);
  assert.match(body, /### A\n\nThe check for A did not run because the CLI reported an error\./);
  assert.match(body, /### B\n\nThis check didn't run: /);
});

// CI-40: the job annotation is plain text; it must name the plan link once, not "choose a plan. Choose a plan: {url}".
for (const [message, expected] of [
  ["This account has used today's run, and the Free plan includes 1 run a day. Runs are available again tomorrow, January 21, at 12:00 AM Pacific. To keep analyzing today, choose a plan. Choose a plan: https://console.example/plan",
    "this account has used today's run, and the Free plan includes 1 run a day. Runs are available again tomorrow, January 21, at 12:00 AM Pacific. To keep analyzing today, choose a plan: https://console.example/plan"],
  ['This allowance is exhausted.', 'this allowance is exhausted. Choose a plan: https://console.example/plan'],
]) test(`the plain refusal text links the plan once: ${message.slice(-50)}`, () => {
  const outcome = classify({ exitCode: 4, stdout: JSON.stringify({ schemaVersion: 1, error: { message, planUrl: 'https://console.example/plan' } }) });
  assert.equal(plainNotChecked(outcome), expected);
});

for (const [cause, sentence] of [
  ['timeout', 'The check for A stopped because the analysis exceeded its 15-minute time limit.'],
  ['budget', "The check for A stopped because the Action reached its 25-minute time limit."],
  ['spawn', 'The check for A did not run because the CLI could not start.'],
  ['unreadable', 'The result of the check for A could not be read.'],
  ['service', 'The check for A could not finish because the CLI reported a service error.'],
]) test(`a ${cause} failure describes its own cause`, async () => {
  const { renderFailure } = await import('../src/render.mjs');
  assert.equal(renderFailure('A', { kind: 'service', cause, message: 'CLI detail.' }).split('\n\n')[0], sentence);
});
