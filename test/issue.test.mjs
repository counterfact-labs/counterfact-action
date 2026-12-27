import test from 'node:test';import assert from 'node:assert/strict';import { renderIssue,parseSections,upsertIssue,findIssue,publishConnectIssue } from '../src/issue.mjs';import { createFakeGitHub } from './helpers/fake-github.mjs';import { daily } from './helpers/outcomes.mjs';
const render=(agents,previousBody=null)=>renderIssue({previousBody,branch:'main',date:'December 18, 2026',agents});
const own=body=>({number:2,title:'Counterfact: agent check',body,userType:'Bot',state:'open'});
test('first daily run creates findings for each agent',async()=>{const gh=createFakeGitHub();const body=render([await daily('A'),await daily('B')]);await upsertIssue(gh,body);assert.equal(gh.issues.length,1);assert.equal(gh.issues[0].title,'Counterfact: agent check');assert.match(body,/^<!-- counterfact-action:issue -->/);assert.match(body,/Counterfact checked commit `abc1234` on December 18, 2026\./);assert.match(body,/<details><summary>Why<\/summary>/);assert.deepEqual([...parseSections(body).keys()],['A','B']);});
test('unchanged agent keeps previous section byte for byte while another changes',async()=>{const old=render([await daily('A'),await daily('B')]);const fresh=render([await daily('A','daily-unchanged'),await daily('B','daily-recorded-clean')],old);assert.equal(parseSections(fresh).get('A'),parseSections(old).get('A'));assert.match(parseSections(fresh).get('B'),/No problems found/);});
test('all agents unchanged or superseded leave the issue alone',async()=>{const old=render([await daily('A'),await daily('B')]);assert.equal(render([await daily('A','daily-unchanged'),await daily('B','daily-superseded')],old),null);});
test('an incomplete superseded result preserves a section with no start marker', async () => {
  const old = render([await daily('A')]);
  const superseded = await daily('A', 'daily-superseded');
  Object.assign(superseded.outcome.result, { analysisComplete: false, warnings: ['An older pass failed.'] });
  assert.equal(render([superseded], old), null);
});
test('unchanged agent without a section shows baseline note',async()=>{const b=render([await daily('A','daily-unchanged')]);assert.match(b,/have not changed since the check recorded at commit `0123456` on December 18, 2026/);});
// CI-42: the note must hold when the issue predates the recorded check, as when an agent is removed from counterfact.yml and added back.
test('an agent re-added to counterfact.yml with unchanged files gets the baseline note without claiming the issue is newer',async()=>{const old=render([await daily('A'),await daily('B')]);const removed=render([await daily('A','daily-unchanged')],old);assert.deepEqual([...parseSections(removed).keys()],['A']);const b=render([await daily('A','daily-unchanged'),await daily('B','daily-unchanged')],removed);const note=parseSections(b).get('B');assert.match(note,/have not changed since the check recorded at commit `0123456`/);assert.match(note,/That check's findings are not listed in this issue\. They appear here after the agent's files change and Counterfact checks the agent again\./);assert.doesNotMatch(b,/created after/);});
test('out of runs keeps sections and adds one complete status sentence',async()=>{const old=render([await daily('A'),await daily('B')]);const b=render([await daily('A','out-of-runs'),await daily('B','out-of-runs')],old);assert.equal(parseSections(b).get('A'),parseSections(old).get('A'));assert.equal((b.match(/The daily check didn't run:/g)||[]).length,1);assert.equal((b.match(/\]\(https/g)||[]).length,1);assert.match(b,/findings below are from the last check/);assert.ok(b.includes("The daily check didn't run: this account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific."));});
test('service, input, and superseded keep old sections',async()=>{const old=render([await daily('A')]);for(const f of ['service-unavailable','remote-required','daily-superseded']){const b=render([await daily('A',f)],old);if(b)assert.equal(parseSections(b).get('A'),parseSections(old).get('A'));if(f==='service-unavailable')assert.match(b,/could not finish because the CLI reported a service error/);}});
test('removed agents are dropped even when the remaining agents are unchanged',async()=>{const old=render([await daily('A'),await daily('B')]);const b=render([await daily('A','daily-unchanged')],old);assert.deepEqual([...parseSections(b).keys()],['A']);});
test('finds lowest numbered own issue ignoring humans and different titles',async()=>{const body=render([await daily('A')]);const gh=createFakeGitHub({issues:[{...own(body),number:9}, {...own(body),number:1,userType:'User'}, {...own(body),number:3,title:'Other'},own(body)]});assert.equal((await findIssue(gh)).number,2);await upsertIssue(gh,body+' updated');assert.equal(gh.issues.length,4);assert.ok(gh.issues.find(i=>i.number===2).body.endsWith(' updated'));});
test('updates a closed issue without reopening or creating another',async()=>{const body=render([await daily('A')]);const gh=createFakeGitHub({issues:[{...own(body),state:'closed'}]});assert.equal(await upsertIssue(gh,body+' new'),'updated');assert.equal(gh.issues.length,1);assert.equal(gh.issues[0].state,'closed');});
test('deleted issue is recreated once',async()=>{const gh=createFakeGitHub();const b=render([await daily('A')]);await upsertIssue(gh,b);gh.issues.splice(0);await upsertIssue(gh,b);await upsertIssue(gh,b);assert.equal(gh.issues.length,1);});
test('broken, nested, and unmatched markers are ignored and checked agents rebuilt',async()=>{for(const body of ['<!-- counterfact-agent:QQ -->\nbroken','<!-- counterfact-agent:??? -->\nbroken\n<!-- /counterfact-agent -->','<!-- counterfact-agent:QQ -->\n<!-- counterfact-agent:Qg -->\nx\n<!-- /counterfact-agent -->'])assert.equal(parseSections(body).size,0);const b=render([await daily('A')],'edited body');assert.equal(parseSections(b).size,1);});
test('oversized issues drop explanations with paired section markers',async()=>{const d=await daily('A');d.outcome.result.findings=Array.from({length:400},(_,i)=>({title:'Finding '+i,file:null,line:null,explanation:'x'.repeat(400)}));const b=render([d]);assert.ok(b.length<=60000);assert.match(b,/more explanations were left out/);assert.equal(parseSections(b).size,1);});
test('issue model content is inert and has no links',async()=>{const d=await daily('@team');d.outcome.result.findings[0].explanation='see [x](https://x) @arya #123 <a href="x">';const b=render([d]);assert.doesNotMatch(b,/https:\/\/|\]\(https|@arya|@team|<a /);});

const at = async (name, fixtureName, startedAt) => ({ ...await daily(name, fixtureName), startedAt });
const T1 = '2026-12-18T14:23:00.000Z', T2 = '2026-12-18T15:00:00.000Z', T3 = '2026-12-19T14:23:00.000Z';

test('an older recorded result never replaces the newer section already shown', async () => {
  const newer = render([await at('A', 'daily-recorded-clean', T2)]);
  assert.equal(render([await at('A', 'daily-recorded', T1)], newer), null);
});

test('an older failure adds no notice above a newer result', async () => {
  const newer = render([await at('A', 'daily-recorded', T2)]);
  for (const f of ['service-unavailable', 'out-of-runs']) assert.equal(render([await at('A', f, T1)], newer), null);
});

test('a newer recorded result replaces the section and records when its check started', async () => {
  const older = render([await at('A', 'daily-recorded', T2)]);
  const newer = render([await at('A', 'daily-recorded-clean', T3)], older);
  assert.match(parseSections(newer).get('A'), /No problems found/);
  assert.ok(parseSections(newer).get('A').includes(`<!-- counterfact-started:${T3} -->`));
});

test('only the agents with newer results change when another agent result is older', async () => {
  const shown = render([await at('A', 'daily-recorded', T2), await at('B', 'daily-recorded', T2)]);
  const mixed = render([await at('A', 'daily-recorded-clean', T1), await at('B', 'daily-recorded-clean', T3)], shown);
  assert.equal(parseSections(mixed).get('A'), parseSections(shown).get('A'));
  assert.match(parseSections(mixed).get('B'), /No problems found/);
});

test('a section saved without a start time is replaced by any result', async () => {
  const legacy = render([await daily('A')]).replace(/<!-- counterfact-started:[^>]* -->\n/g, '');
  assert.match(parseSections(render([await at('A', 'daily-recorded-clean', T1)], legacy)).get('A'), /No problems found/);
});

test('a healthy unchanged check removes an earlier failure notice and keeps the findings', async () => {
  const recorded = render([await at('A', 'daily-recorded', T1)]);
  const failed = render([await at('A', 'service-unavailable', T2)], recorded);
  assert.match(failed, /could not finish because the CLI reported a service error/);
  const recovered = render([await at('A', 'daily-unchanged', T3)], failed);
  assert.notEqual(recovered, null);
  assert.doesNotMatch(recovered, /could not run|did not run|last check that ran/);
  assert.equal(parseSections(recovered).get('A'), parseSections(recorded).get('A'));
  assert.equal(render([await at('A', 'daily-unchanged', T3)], recovered), null);
});

test('a connect notice preserves the previously reported refusal period', async () => {
  const refused = await daily('A', 'out-of-runs');
  const gh = createFakeGitHub({ issues: [own(render([refused]))] });
  await publishConnectIssue(gh, 'https://console.example/connect');
  assert.match(gh.issues[0].body, /Connect this repository/);
  const body = render([refused], gh.issues[0].body);
  assert.doesNotMatch(body, /The daily check didn't run/);
  assert.equal(render([refused], body), null);
});

for (const next of ['daily-recorded', 'service-unavailable']) test(`${next} updates the issue without repeating a refusal from the same period`, async () => {
  const refused = await daily('B', 'out-of-runs');
  const stopped = render([refused]);
  const recovered = render([await daily('A', 'daily-recorded-clean'), await daily('B', 'daily-recorded-clean')], stopped);
  assert.doesNotMatch(recovered, /The daily check didn't run/);
  const updated = render([await daily('A', next), refused], recovered);
  if (next === 'daily-recorded') assert.match(parseSections(updated).get('A'), /\*\*Findings\*\*/);
  else assert.match(updated, /CLI reported a service error/);
  assert.doesNotMatch(updated, /The daily check didn't run/);
  const removed = render([refused], updated);
  assert.deepEqual([...parseSections(removed).keys()], ['B']);
  assert.equal(render([refused], removed), null);
});

test('a current allowance notice survives an outage and the following refusal', async () => {
  const refused = await daily('A', 'out-of-runs');
  const stopped = render([refused]);
  const outage = render([await daily('A', 'service-unavailable')], stopped);
  assert.match(outage, /CLI reported a service error/);
  assert.equal(render([refused], outage), stopped);
  assert.match(stopped, /The daily check didn't run: this account/);
});

test('recovered findings retain their original date and leave an accurate issue alone', async () => {
  const agent = await at('A', 'daily-recorded', T1);
  const original = render([agent]);
  const recovered = renderIssue({ previousBody: null, branch: 'main', date: 'December 27, 2026', agents: [agent] });
  assert.equal(recovered, original);
  assert.equal(renderIssue({ previousBody: original, branch: 'main', date: 'December 27, 2026', agents: [agent] }), null);
});

test('every service failure remains visible alongside an allowance notice', async () => {
  const refused = await daily('A', 'out-of-runs');
  const old = render([refused]);
  const agents = [refused, { name: 'B', outcome: { kind: 'service', message: 'First service error.' } }, { name: 'C', outcome: { kind: 'service', message: 'Second service error.' } }];
  const body = render(agents, old);
  assert.match(body, /First service error/);
  assert.match(body, /Second service error/);
  assert.match(body, /used its 3 runs/);
});

test('mixed failures show every service error and preserve the allowance notice', async () => {
  const agents = [await daily('A', 'service-unavailable'), await daily('B', 'out-of-runs')];
  const stopped = renderIssue({ previousBody: null, branch: 'main', date: 'December 18, 2026', now: Date.parse('2026-12-18T20:00:00Z'), agents });
  assert.match(stopped, /The check for A could not finish/);
  assert.match(stopped, /The daily check didn't run: this account/);
  assert.equal(renderIssue({ previousBody: stopped, branch: 'main', date: 'December 19, 2026', now: Date.parse('2026-12-19T20:00:00Z'), agents }), null);
  const updated = renderIssue({ previousBody: stopped, branch: 'main', date: 'December 19, 2026', now: Date.parse('2026-12-19T20:00:00Z'), agents: [await daily('A', 'service-unavailable'), await daily('B', 'service-unavailable')] });
  assert.match(updated, /The check for A could not finish/);
  assert.match(updated, /The check for B could not finish/);
  assert.match(updated, /The daily check didn't run: this account/);
});

test('repeated refusals still remove agents deleted from the configuration', async () => {
  const refused = await daily('A', 'out-of-runs');
  const shown = render([refused, await daily('B')]);
  const updated = render([refused], shown);
  assert.notEqual(updated, null);
  assert.deepEqual([...parseSections(updated).keys()], []);
  assert.match(updated, /The daily check didn't run: this account/);
  assert.equal(render([refused], updated), null);
});

test('old daily markers are pruned when a new daily-limit notice is shown', async () => {
  const refused = await daily('A', 'daily-run-limit');
  const first = render([refused]);
  const second = renderIssue({ previousBody: first, branch: 'main', date: 'December 19, 2026', agents: [refused] });
  assert.equal((second.match(/<!-- counterfact-action:refusal:/g) ?? []).length, 1);
  assert.match(second, /The daily check on December 19, 2026 did not run:/);
});

test('an expired period notice clears when a later outage occurs', async () => {
  const stopped = render([await daily('A', 'out-of-runs')]);
  const body = renderIssue({ previousBody: stopped, branch: 'main', date: 'January 1, 2027', now: Date.parse('2027-01-01T08:01:00Z'), agents: [await daily('A', 'service-unavailable')] });
  assert.doesNotMatch(body, /The daily check didn't run/);
  assert.match(body, /CLI reported a service error/);
});

test('a daily limit cannot displace a current monthly allowance notice', async () => {
  const stopped = render([await daily('A', 'out-of-runs')]);
  const body = render([await daily('A', 'daily-run-limit')], stopped);
  assert.match(body ?? stopped, /The daily check didn't run: this account has used its 3 runs for this month/);
});

const fileSection = '<details><summary>Files analyzed (3)</summary>\n\n' +
  '`prompt.md`\n`tools.py`\n`config.json`\n\nNot analyzed:\n\n' +
  '`big.md`: too large\n`key.env`: contains a secret\n\n</details>';
const issuePrefix = '<!-- counterfact-action:issue -->\n\nCounterfact checks `main` once a day when an agent\'s files have changed. This issue lists the latest findings for each agent in counterfact.yml.\n\n<!-- counterfact-agent:QQ -->\n';
const cleanSection = '### A\n\nCounterfact checked commit `abc1234` on December 18, 2026.\n\nNo problems found in the agent\'s files.';
const issueEnd = '\n<!-- /counterfact-agent -->';
function fileLists(agent) {
  Object.assign(agent.outcome.result, { analyzedFiles: ['prompt.md', 'tools.py', 'config.json'],
    omittedFiles: [{ path: 'big.md', reason: 'too-large' }, { path: 'key.env', reason: 'secret' }] });
  return agent;
}
test('a daily agent lists three analyzed and two omitted files after findings', async () => {
  const agent = fileLists(await daily('A', 'daily-recorded-clean'));
  assert.equal(render([agent]), issuePrefix + cleanSection + '\n\n' + fileSection + issueEnd);
});
test('an older daily result has no files block', async () => {
  assert.equal(render([await daily('A', 'daily-recorded-clean')]), issuePrefix + cleanSection + issueEnd);
});
test('daily issue trimming drops the files block before finding explanations', async () => {
  const agent = fileLists(await daily('A', 'daily-recorded-clean'));
  agent.outcome.result.findings = [{ title: 'A rule is missing.', explanation: 'Keep this explanation.' }];
  agent.outcome.result.analyzedFiles = ['x'.repeat(60_000)];
  assert.equal(render([agent]), issuePrefix + cleanSection.replace("No problems found in the agent's files.",
    '**Findings**\n\nA rule is missing.\n\n<details><summary>Why</summary>\n\nKeep this explanation.\n\n</details>') + issueEnd);
});
test('unchanged daily sections preserve the previous file lists', async () => {
  const previous = render([fileLists(await daily('A', 'daily-recorded-clean'))]);
  assert.equal(render([await daily('A', 'daily-unchanged')], previous), null);
});
test('an empty selection reports no files to check in the daily issue', async () => {
  const agent = await daily('A', 'daily-recorded-clean');
  Object.assign(agent.outcome.result, { analyzedFiles: [], omittedFiles: [{ path: 'unrelated.md', reason: 'not-part-of-agent' }] });
  assert.equal(render([agent]), issuePrefix + cleanSection.replace("No problems found in the agent's files.", 'This agent has no files to check.') +
    '\n\n<details><summary>Files analyzed (0)</summary>\n\nNot analyzed:\n\n`unrelated.md`: not part of this agent\n\n</details>' + issueEnd);
});

// CI-39: a monthly refusal on a daytime run by hand must not say "Tonight's", and a notice an older Action wrote keeps reading the same way.
test('a monthly refusal notice names no time of day, and an older notice is carried with the same prefix', async () => {
  const refused = await daily('A', 'out-of-runs');
  const stopped = render([refused]);
  assert.doesNotMatch(stopped, /Tonight/);
  assert.match(stopped, /\n\nThe daily check didn't run: this account has used its 3 runs for this month\./);
  const older = stopped.replace("The daily check didn't run: ", "Tonight's check didn't run: ");
  const carried = render([refused, await daily('B')], older);
  assert.doesNotMatch(carried, /Tonight/);
  assert.equal((carried.match(/The daily check didn't run: this account/g) ?? []).length, 1);
});

test('an earlier unrelated failure cannot hide the capacity notice', async () => {
  const unreadable = { name: 'A', outcome: { kind: 'service', retryable: false, message: 'unreadable' } };
  const blocked = { name: 'B', outcome: { kind: 'service', retryable: true, capacityNotice: 'Counterfact is still at capacity. A new run of this check will start automatically in 15 minutes.' } };
  assert.match(render([unreadable, blocked]), /A new run of this check will start automatically/);
});

for (const previousFindings of [false, true]) test(`daily capacity is shared across waiting agents, previous findings: ${previousFindings}`, async () => {
  const previous = previousFindings ? render([await daily('A'), await daily('B'), await daily('C')]) : null;
  const capacityNotice = 'Counterfact is still at capacity. A new run of this check will start automatically in 15 minutes.';
  const blocked = name => ({ name, outcome: { kind: 'service', capacityNotice } });
  const other = { name: 'C', outcome: { kind: 'input', message: 'The prompt is missing.' } };
  const body = render([other, blocked('A'), blocked('B')], previous);
  assert.equal(body.split(capacityNotice).length - 1, 1);
  assert.equal(body.split('The findings below are from the last check that ran.').length - 1, previousFindings ? 1 : 0);
  assert.ok(body.indexOf(capacityNotice) < body.indexOf('The check for C'));
  if (previousFindings) {
    assert.ok(body.indexOf('The prompt is missing.') < body.indexOf('The findings below'));
    for (const [name, section] of parseSections(previous)) assert.equal(parseSections(body).get(name), section);
  }
});

test('several daily service errors share one previous-findings sentence after all failures', async () => {
  const previous = render([await daily('A'), await daily('B')]);
  const body = render([await daily('A', 'service-unavailable'), await daily('B', 'service-unavailable')], previous);
  assert.equal(body.split('The findings below are from the last check that ran.').length - 1, 1);
  for (const name of ['A', 'B']) {
    assert.ok(body.indexOf(`The check for ${name}`) < body.indexOf('The findings below'));
    assert.equal(parseSections(body).get(name), parseSections(previous).get(name));
  }
});

test('refusals after an outage retain the previous-findings sentence exactly once', async () => {
  const first = render([await daily('A')]);
  const refused = await daily('A', 'out-of-runs');
  const stopped = render([refused], first);
  const outage = render([await daily('A', 'service-unavailable')], stopped);
  const shown = render([refused], outage);
  assert.equal(shown, stopped);
  assert.equal((shown.match(/The findings below are from the last check that ran\./g) ?? []).length, 1);
  assert.equal(parseSections(shown).get('A'), parseSections(first).get('A'));
});
