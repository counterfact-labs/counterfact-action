import { copy, pacificDate } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { codeText, renderFindings, renderNotChecked, fitToLimit } from './render.mjs';
export function parseSections(body) {
  const sections = new Map();
  const re = /<!-- counterfact-agent:([A-Za-z0-9_-]+) -->\n([\s\S]*?)\n<!-- \/counterfact-agent -->/g;
  for (const match of body.matchAll(re)) {
    if (match[2].includes('<!-- counterfact-agent:')) continue;
    const name = Buffer.from(match[1], 'base64url').toString('utf8');
    if (!name || Buffer.from(name).toString('base64url') !== match[1]) continue;
    if (!sections.has(name)) sections.set(name, match[2]);
  }
  return sections;
}
const STARTED = /^<!-- counterfact-started:(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) -->\n/;
const startedOf = section => section?.match(STARTED)?.[1] ?? null;
const validStart = value => typeof value === 'string' && STARTED.test(`<!-- counterfact-started:${value} -->\n`);
export function renderIssue({ previousBody, branch, date, agents }) {
  const previous = parseSections(previousBody ?? '');
  // Overlapping runs can finish out of order; a result from a check that started earlier than the one shown is dropped.
  const isCurrent = a => { const shown = startedOf(previous.get(a.name)); return !shown || !validStart(a.startedAt) || a.startedAt >= shown; };
  const current = agents.filter(isCurrent);
  if (previousBody && agents.length && !current.length) return null;
  const parts = [copy.issueMarker, copy.issueIntro(codeText(branch))];
  const service = current.find(a => a.outcome.kind === 'service');
  const refused = current.find(a => a.outcome.kind === 'out_of_runs');
  if (service) parts.push(copy.dailyUnavailable(date) + copy.lastCheckNote);
  if (refused) parts.push(renderNotChecked(refused.outcome, copy.dailyNotChecked(date)) + copy.lastCheckNote);
  for (const agent of agents) {
    const { outcome } = agent;
    let section = previous.get(agent.name);
    if (current.includes(agent) && outcome.kind === 'ok' && outcome.result.comparison === 'recorded') {
      const started = validStart(agent.startedAt) ? `<!-- counterfact-started:${agent.startedAt} -->\n` : '';
      section = started + [copy.agentHeading(toInertText(agent.name)), copy.agentCheckedAt(codeText(agent.sha.slice(0, 7)), date), outcome.result.findings.length ? copy.findingsHeading + '\n' + renderFindings(outcome.result.findings, Infinity).text : copy.noFindings].join('\n\n');
    } else if (!section && outcome.kind === 'ok' && outcome.result.comparison === 'unchanged') {
      const baseline = outcome.result.baseline;
      section = [copy.agentHeading(toInertText(agent.name)), copy.unchangedNoSection(codeText(baseline?.commit?.slice(0, 7)), baseline?.recordedAt ? pacificDate(baseline.recordedAt) : date)].join('\n\n');
    }
    if (section) parts.push(`${copy.sectionStart(Buffer.from(agent.name).toString('base64url'))}\n${section}\n${copy.sectionEnd}`);
  }
  const body = fitToLimit(parts);
  // Unchanged days write nothing unless a section is missing, an agent was removed, or an old notice must clear.
  return previousBody !== null && body === previousBody ? null : body;
}
export async function findIssue(github) {
  return (await github.listBotIssues()).filter(i => i.userType === 'Bot' && i.title === copy.issueTitle && i.body.startsWith(copy.issueMarker)).sort((a, b) => a.number - b.number)[0] ?? null;
}
export async function upsertIssue(github, body) {
  const issue = await findIssue(github);
  if (issue) { await github.updateIssue(issue.number, body); return 'updated'; }
  await github.createIssue(copy.issueTitle, body); return 'created';
}
// A check with no findings stays quiet: it opens no issue, and it closes the open one after showing that the findings are gone.
// New findings reopen only an issue this action closed; an issue a maintainer closed stays closed and is updated in place.
const CLOSED_CLEAN = '\n<!-- counterfact-action:closed-clean -->';
export async function publishIssue(github, { previous, body, clean }) {
  const shown = body ?? previous?.body ?? '';
  // Only findings open or reopen an issue. An outage or an empty plan never does; it may still update an issue that is already open.
  if (!shown.includes(copy.findingsHeading)) {
    if (previous?.state !== 'open') return 'quiet';
    if (clean) { await github.updateIssue(previous.number, shown + CLOSED_CLEAN, 'closed'); return 'closed'; }
    if (body === null) return 'unchanged';
    await github.updateIssue(previous.number, body); return 'updated';
  }
  if (previous?.state === 'closed' && previous.body.endsWith(CLOSED_CLEAN)) {
    await github.updateIssue(previous.number, body ?? previous.body.slice(0, -CLOSED_CLEAN.length), 'open'); return 'reopened';
  }
  if (body === null) return 'unchanged';
  if (previous) { await github.updateIssue(previous.number, body); return 'updated'; }
  await github.createIssue(copy.issueTitle, body); return 'created';
}
// A repository not yet linked to an account gets one sentence and the link. A closed issue stays closed.
export async function publishConnectIssue(github, connectUrl) {
  const previous = await findIssue(github);
  const body = [copy.issueMarker, copy.notConnected(connectUrl)].join('\n\n');
  if (!previous) { await github.createIssue(copy.issueTitle, body); return 'created'; }
  if (previous.state === 'closed') return 'quiet';
  if (previous.body === body) return 'unchanged';
  await github.updateIssue(previous.number, body); return 'updated';
}
