import { copy, pacificDate } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { codeText, renderFindings, renderFiles, renderNotChecked, fitToLimit } from './render.mjs';
import { refusalMarker, refusalMarkers, currentDailyMarkers, currentRefusalNotice } from './refusal.mjs';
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
export function renderIssue({ previousBody, branch, date, agents, now = Date.now(), oncePerPeriod = true }) {
  const previous = parseSections(previousBody ?? '');
  // Overlapping runs can finish out of order; a result from a check that started earlier than the one shown is dropped.
  const isCurrent = a => { const shown = startedOf(previous.get(a.name)); return !shown || !validStart(a.startedAt) || a.startedAt >= shown; };
  const current = agents.filter(isCurrent);
  if (previousBody && agents.length && !current.length) return null;
  const service = current.find(a => a.outcome.capacityNotice) ?? current.find(a => a.outcome.kind === 'service');
  const refused = current.find(a => a.outcome.kind === 'out_of_runs');
  const markers = oncePerPeriod ? currentDailyMarkers(previousBody, date) : [];
  const marker = oncePerPeriod && refused ? refusalMarker(refused.outcome, date, now) : null;
  const previousNotice = oncePerPeriod ? currentRefusalNotice(previousBody, date, now) : null;
  const dailyNoticeShown = refused?.outcome.dailyLimit && previousNotice;
  const refusalShown = marker && (markers.includes(marker) || dailyNoticeShown);
  if (marker && !refusalShown) markers.push(marker);
  const parts = [copy.issueMarker, ...markers, copy.issueIntro(codeText(branch))];
  let notice = (service || refused) ? previousNotice : null;
  if (refused && !oncePerPeriod) notice = renderNotChecked(refused.outcome, copy.dailyNotChecked(date), true) + copy.lastCheckNote;
  else if (refused && !refusalShown) notice = renderNotChecked(refused.outcome, refused.outcome.runsExhausted ? copy.tonightNotChecked : copy.dailyNotChecked(date)) + (previous.size ? copy.lastCheckNote : '');
  // Legacy output lists both failures. Once-per-period notices take priority so
  // subsequent outages cannot replace them with a new dated line each night.
  if (service?.outcome.capacityNotice) parts.push(service.outcome.capacityNotice + (previous.size ? copy.lastCheckNote : ''));
  else if (service && (!oncePerPeriod || !notice)) parts.push(copy.dailyUnavailable(date, copy.lastCheckNote));
  if (notice) parts.push(notice);
  for (const agent of agents) {
    const { outcome } = agent;
    let section = previous.get(agent.name);
    if (current.includes(agent) && outcome.kind === 'empty') {
      const started = validStart(agent.startedAt) ? `<!-- counterfact-started:${agent.startedAt} -->\n` : '';
      section = started + [copy.agentHeading(toInertText(agent.name)), copy.noFilesToCheck].join('\n\n');
    } else if (current.includes(agent) && outcome.kind === 'ok' && outcome.result.comparison === 'recorded') {
      const started = validStart(agent.startedAt) ? `<!-- counterfact-started:${agent.startedAt} -->\n` : '';
      const findings = outcome.result.analyzedFiles?.length === 0 ? copy.noFilesToCheck : outcome.result.findings.length ? copy.findingsHeading + '\n\n' + renderFindings(outcome.result.findings, Infinity).text : copy.noFindings;
      section = started + [copy.agentHeading(toInertText(agent.name)), copy.agentCheckedAt(codeText(agent.sha.slice(0, 7)), date), findings, renderFiles(outcome.result)].filter(Boolean).join('\n\n');
    } else if (!section && outcome.kind === 'ok' && outcome.result.comparison === 'unchanged') {
      const baseline = outcome.result.baseline;
      section = [copy.agentHeading(toInertText(agent.name)), copy.unchangedNoSection(codeText(baseline?.commit?.slice(0, 7)), baseline?.recordedAt ? pacificDate(baseline.recordedAt) : date), renderFiles(outcome.result)].filter(Boolean).join('\n\n');
    }
    if (section) parts.push(`${copy.sectionStart(Buffer.from(agent.name).toString('base64url'))}\n${section}\n${copy.sectionEnd}`);
  }
  let body = fitToLimit(parts);
  // A dismissal of a notice-only issue must not silence its first findings.
  // Consume this marker as soon as findings are shown, even if the issue is open.
  if (previousBody?.endsWith(ALLOWANCE_ONLY) && !body.includes(copy.findingsHeading)) body += ALLOWANCE_ONLY;
  const recorded = current.some(agent => agent.outcome.kind === 'ok' && agent.outcome.result.comparison === 'recorded');
  if (oncePerPeriod && refusalShown && !recorded && previousBody?.endsWith(CLOSED_CLEAN)) body += CLOSED_CLEAN;
  if (service?.outcome.capacityNotice && previousBody?.endsWith(CLOSED_CLEAN) && !body.includes(copy.findingsHeading) && !body.endsWith(CLOSED_CLEAN)) body += CLOSED_CLEAN;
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
// New findings reopen an issue this action closed or opened solely for an allowance or capacity notice.
// An issue a maintainer closed while it listed findings stays closed and is updated in place.
const CLOSED_CLEAN = '\n<!-- counterfact-action:closed-clean -->';
const ALLOWANCE_ONLY = '\n\n<!-- counterfact-action:allowance-only -->';
export async function publishIssue(github, { previous, body, clean, runsExhausted = false, capacityWaiting = false, oncePerPeriod = true }) {
  if (oncePerPeriod && body === null && !clean) return 'unchanged';
  // Exhausted accounts get one notice per period. Capacity waits can also open a notice-only issue.
  const newPeriod = oncePerPeriod && runsExhausted && refusalMarkers(body).some(marker => !refusalMarkers(previous?.body).includes(marker));
  if (newPeriod) {
    if (previous?.state !== 'open' && !body.includes(copy.findingsHeading) && !body.endsWith(ALLOWANCE_ONLY)) body += ALLOWANCE_ONLY;
    if (previous) { await github.updateIssue(previous.number, body, previous.state === 'closed' ? 'open' : undefined); return previous.state === 'closed' ? 'reopened' : 'updated'; }
    await github.createIssue(copy.issueTitle, body); return 'created';
  }
  if (capacityWaiting && body !== null && !body.includes(copy.findingsHeading)) {
    if ((!previous || !previous.body.includes(copy.findingsHeading)) && !body.endsWith(ALLOWANCE_ONLY) && !body.endsWith(CLOSED_CLEAN)) body += ALLOWANCE_ONLY;
    if (previous) await github.updateIssue(previous.number, body);
    else await github.createIssue(copy.issueTitle, body);
    return previous ? 'updated' : 'created';
  }
  const shown = body ?? previous?.body ?? '';
  // Outages and daily limits stay quiet without an open issue.
  if (!shown.includes(copy.findingsHeading)) {
    if (previous?.state !== 'open') return 'quiet';
    if (clean) { await github.updateIssue(previous.number, shown + CLOSED_CLEAN, 'closed'); return 'closed'; }
    if (body === null) return 'unchanged';
    await github.updateIssue(previous.number, body); return 'updated';
  }
  if (previous?.state === 'closed' && (previous.body.endsWith(CLOSED_CLEAN) || previous.body.endsWith(ALLOWANCE_ONLY))) {
    const marker = previous.body.endsWith(CLOSED_CLEAN) ? CLOSED_CLEAN : ALLOWANCE_ONLY;
    await github.updateIssue(previous.number, body ?? previous.body.slice(0, -marker.length), 'open'); return 'reopened';
  }
  if (body === null) return 'unchanged';
  if (previous) { await github.updateIssue(previous.number, body); return 'updated'; }
  await github.createIssue(copy.issueTitle, body); return 'created';
}
// A repository not yet linked to an account gets one sentence and the link. A closed issue stays closed.
export async function publishConnectIssue(github, connectUrl, oncePerPeriod = true) {
  const previous = await findIssue(github);
  const body = [copy.issueMarker, ...(oncePerPeriod ? refusalMarkers(previous?.body) : []), copy.notConnected(connectUrl)].join('\n\n');
  if (!previous) { await github.createIssue(copy.issueTitle, body); return 'created'; }
  if (previous.state === 'closed') return 'quiet';
  if (previous.body === body) return 'unchanged';
  await github.updateIssue(previous.number, body); return 'updated';
}
