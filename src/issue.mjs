import { copy, pacificDate } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { codeText, renderFindings, renderFiles, renderNotChecked, renderFailure, fitToLimit } from './render.mjs';
import { refusalMarker, refusalMarkers, currentDailyMarkers, currentRefusalNotice } from './refusal.mjs';
import { isAnalysisComplete } from './analysis.mjs';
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
export function hasRecordedSection(body, name, commit) {
  const section = parseSections(body ?? '').get(name);
  return typeof commit === 'string' && section?.match(/^Counterfact checked commit `([^`]+)` on /m)?.[1] === commit.slice(0, 7);
}
// A completed response can leave an earlier section in place, so its status still matters.
export function retainedIncompleteSections(body, agents) {
  const sections = parseSections(body ?? '');
  return agents.filter(agent => agent.outcome.kind === 'ok' && isAnalysisComplete(agent.outcome.result))
    .map(agent => ({ name: agent.name, section: sections.get(agent.name) }))
    .filter(({ section }) => section?.split('\n\n')[2]?.startsWith(copy.analysisIncomplete));
}
const isQuietIssue = (previous, body = previous?.body ?? '') => previous?.state !== 'open' && !body.includes(copy.findingsHeading);
export function resultsRecoveryNotice(previous, unrecovered) {
  if (!unrecovered.some(({ name, commit }) => !hasRecordedSection(previous?.body, name, commit))) return null;
  return previous?.state !== 'open'
    ? { kind: 'log', message: copy.resultsRestoreQuiet }
    : { kind: 'warning', message: copy.resultsRestoreFailed };
}
const STARTED = /^<!-- counterfact-started:(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) -->\n/;
const startedOf = section => section?.match(STARTED)?.[1] ?? null;
const validStart = value => typeof value === 'string' && STARTED.test(`<!-- counterfact-started:${value} -->\n`);
export function renderIssue({ previousBody, branch, date, agents, failure = null, now = Date.now(), oncePerPeriod = true, failurePosts = true, retainSuperseded = true, retainedSections = [] }) {
  const previous = parseSections(previousBody ?? '');
  const retained = new Map(retainedSections.map(({ name, section }) => [name, section]));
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
  const checkFailed = Boolean(failure || current.some(agent => ['service', 'input'].includes(agent.outcome.kind)));
  const sharedNote = failurePosts && checkFailed;
  const inlineNote = sharedNote ? '' : copy.lastCheckNote;
  let notice = (service || refused || (failurePosts && checkFailed)) ? previousNotice : null;
  if (refused && !oncePerPeriod) notice = renderNotChecked(refused.outcome, copy.dailyNotChecked(date), true) + inlineNote;
  else if (refused && !refusalShown) notice = renderNotChecked(refused.outcome, refused.outcome.runsExhausted ? copy.tonightNotChecked : copy.dailyNotChecked(date)) + (previous.size ? inlineNote : '');
  if (!failurePosts && service?.outcome.capacityNotice) parts.push(service.outcome.capacityNotice + (previous.size ? copy.lastCheckNote : ''));
  else if (!failurePosts && service && (!oncePerPeriod || !notice)) parts.push(copy.dailyUnavailable(date, copy.lastCheckNote));
  if (failurePosts && service?.outcome.capacityNotice) parts.push(service.outcome.capacityNotice);
  for (const failed of current.filter(agent => failurePosts && agent.outcome.kind === 'service' && !agent.outcome.capacityNotice)) {
    parts.push(renderFailure(failed.name, failed.outcome));
  }
  if (notice) parts.push(sharedNote ? notice.replace(copy.lastCheckNote, '') : notice);
  for (const agent of current.filter(agent => failurePosts && agent.outcome.kind === 'input')) parts.push(renderFailure(agent.name, agent.outcome));
  if (failure) parts.push(failure);
  if (sharedNote && previous.size) parts.push(copy.lastCheckNote.trim());
  if (failure) {
    for (const [name, section] of previous) if (!agents.some(agent => agent.name === name)) parts.push(`${copy.sectionStart(Buffer.from(name).toString('base64url'))}\n${section}\n${copy.sectionEnd}`);
  }
  for (const agent of agents) {
    const { outcome } = agent;
    let section = previous.get(agent.name);
    if (current.includes(agent) && outcome.kind === 'empty') {
      const started = validStart(agent.startedAt) ? `<!-- counterfact-started:${agent.startedAt} -->\n` : '';
      section = started + [copy.agentHeading(toInertText(agent.name)), copy.noFilesToCheck].join('\n\n');
    } else if (current.includes(agent) && outcome.kind === 'ok' && (!retainSuperseded || outcome.result.comparison !== 'superseded') && (outcome.result.comparison === 'recorded' || !isAnalysisComplete(outcome.result))) {
      const started = validStart(agent.startedAt) ? `<!-- counterfact-started:${agent.startedAt} -->\n` : '';
      const complete = isAnalysisComplete(outcome.result);
      const findings = complete && outcome.result.analyzedFiles?.length === 0 ? copy.noFilesToCheck : outcome.result.findings.length ? copy.findingsHeading + '\n\n' + renderFindings(outcome.result.findings, Infinity).text : complete ? copy.noFindings : '';
      section = started + [copy.agentHeading(toInertText(agent.name)), copy.agentCheckedAt(codeText(agent.sha.slice(0, 7)), validStart(agent.startedAt) ? pacificDate(agent.startedAt) : date), complete ? '' : renderFailure(agent.name, outcome), findings, renderFiles(outcome.result)].filter(Boolean).join('\n\n');
    } else if (!section && outcome.kind === 'ok' && outcome.result.comparison === 'unchanged') {
      const baseline = outcome.result.baseline;
      section = [copy.agentHeading(toInertText(agent.name)), copy.unchangedNoSection(codeText(baseline?.commit?.slice(0, 7)), baseline?.recordedAt ? pacificDate(baseline.recordedAt) : date), renderFiles(outcome.result)].filter(Boolean).join('\n\n');
    }
    section = retained.get(agent.name) ?? section;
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
export async function publishIssue(github, { previous, body, clean, failed = false, runsExhausted = false, capacityWaiting = false, oncePerPeriod = true }) {
  if (oncePerPeriod && body === null && !clean) return 'unchanged';
  // Exhausted accounts get one notice per period. Capacity waits can also open a notice-only issue.
  const newPeriod = oncePerPeriod && runsExhausted && refusalMarkers(body).some(marker => !refusalMarkers(previous?.body).includes(marker));
  if (newPeriod) {
    if (previous?.state !== 'open' && !body.includes(copy.findingsHeading) && !body.endsWith(ALLOWANCE_ONLY)) body += ALLOWANCE_ONLY;
    if (previous) { await github.updateIssue(previous.number, body, previous.state === 'closed' ? 'open' : undefined); return previous.state === 'closed' ? 'reopened' : 'updated'; }
    await github.createIssue(copy.issueTitle, body); return 'created';
  }
  if (failed && previous?.state === 'closed' && previous.body.endsWith(CLOSED_CLEAN) && body !== null) {
    await github.updateIssue(previous.number, body.replace(CLOSED_CLEAN, ''), 'open'); return 'reopened';
  }
  if ((capacityWaiting || failed) && body !== null && !body.includes(copy.findingsHeading)) {
    if ((!previous || !previous.body.includes(copy.findingsHeading)) && !body.endsWith(ALLOWANCE_ONLY) && !body.endsWith(CLOSED_CLEAN)) body += ALLOWANCE_ONLY;
    if (previous) await github.updateIssue(previous.number, body);
    else await github.createIssue(copy.issueTitle, body);
    return previous ? 'updated' : 'created';
  }
  const shown = body ?? previous?.body ?? '';
  // Daily limits stay quiet without an open issue; failure and capacity posts are handled above.
  if (!shown.includes(copy.findingsHeading)) {
    if (isQuietIssue(previous, shown)) return 'quiet';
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
