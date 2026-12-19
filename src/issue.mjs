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
export function renderIssue({ previousBody, branch, date, agents }) {
  const previous = parseSections(previousBody ?? '');
  const unchanged = agents.every(a => a.outcome.kind === 'ok' && ['unchanged', 'superseded'].includes(a.outcome.result.comparison));
  // Repair missing sections and drop removed agents, even on an unchanged day.
  if (previousBody && unchanged && previous.size === agents.length && agents.every(a => previous.has(a.name))) return null;
  const parts = [copy.issueMarker, copy.issueIntro(codeText(branch))];
  const service = agents.find(a => a.outcome.kind === 'service');
  const refused = agents.find(a => a.outcome.kind === 'out_of_runs');
  if (service) parts.push(copy.dailyUnavailable(date) + copy.lastCheckNote);
  if (refused) parts.push(renderNotChecked(refused.outcome, copy.dailyNotChecked(date)) + copy.lastCheckNote);
  for (const agent of agents) {
    const { outcome } = agent;
    let section = previous.get(agent.name);
    if (outcome.kind === 'ok' && outcome.result.comparison === 'recorded') {
      section = [copy.agentHeading(toInertText(agent.name)), copy.agentCheckedAt(codeText(agent.sha.slice(0, 7)), date), outcome.result.findings.length ? copy.findingsHeading + '\n' + renderFindings(outcome.result.findings, Infinity).text : copy.noFindings].join('\n\n');
    } else if (!section && outcome.kind === 'ok' && outcome.result.comparison === 'unchanged') {
      const baseline = outcome.result.baseline;
      section = [copy.agentHeading(toInertText(agent.name)), copy.unchangedNoSection(codeText(baseline?.commit?.slice(0, 7)), baseline?.recordedAt ? pacificDate(baseline.recordedAt) : date)].join('\n\n');
    }
    if (section) parts.push(`${copy.sectionStart(Buffer.from(agent.name).toString('base64url'))}\n${section}\n${copy.sectionEnd}`);
  }
  return fitToLimit(parts);
}
export async function findIssue(github) {
  return (await github.listBotIssues()).filter(i => i.userType === 'Bot' && i.title === copy.issueTitle && i.body.startsWith(copy.issueMarker)).sort((a, b) => a.number - b.number)[0] ?? null;
}
export async function upsertIssue(github, body) {
  const issue = await findIssue(github);
  if (issue) { await github.updateIssue(issue.number, body); return 'updated'; }
  await github.createIssue(copy.issueTitle, body); return 'created';
}
