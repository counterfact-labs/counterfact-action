import { MARKER, fitToLimit, LATEST_START, LATEST_END } from './render.mjs';
import { refusalMarkers } from './refusal.mjs';
import { copy } from './copy.mjs';
import { validCapacityRequest } from './request.mjs';
const CAPACITY_MARKER = '<!-- counterfact-action:capacity-request:';
const capacityMarker = request => `${CAPACITY_MARKER}${request} -->`;
export async function findOwnComment(github, number) {
  return (await github.listIssueComments(number)).find(c => c.userType === 'Bot' && c.body.startsWith(MARKER)) ?? null;
}
const CHECKED = copy.checkedCommit('').split('`')[0];
// The visible results of an earlier check in this reply, without its markers or an earlier unchecked notice.
function earlierResults(body) {
  let rest = (body ?? '').slice(MARKER.length).replace(/^(?:\s*<!-- counterfact-action:(?:refusal:[A-Za-z0-9_-]+|capacity-request:[1-9][0-9]*:[A-Za-z0-9_-]+) -->)*\s*/, '');
  if (!rest.startsWith(copy.title)) return null;
  rest = rest.slice(copy.title.length).trimStart();
  if (rest.startsWith(LATEST_START)) {
    const end = rest.indexOf(LATEST_END);
    if (end < 0) return null;
    rest = rest.slice(end + LATEST_END.length).trimStart();
  }
  return rest.startsWith(CHECKED) ? rest : null;
}
// Rendered agent headings are inert single lines. Keep only result-bearing sections of blocked agents.
function agentSections(body = '') {
  const headings = [...body.matchAll(/^### [^\n]+$/gm)];
  return new Map(headings.map((heading, index) => [heading[0], {
    start: heading.index, end: headings[index + 1]?.index ?? body.length,
    text: body.slice(heading.index, headings[index + 1]?.index ?? body.length).trimEnd(),
  }]));
}
function keepBlockedResults(body, previousBody, preserveAgents) {
  const previous = agentSections(previousBody), current = agentSections(body);
  for (const heading of [...preserveAgents].reverse()) {
    const prior = previous.get(heading), slot = current.get(heading);
    if (!slot || !prior || ![copy.newHeading, copy.findingsHeading, copy.noNew, copy.noFilesToCheck].some(text => prior.text.includes(text))) continue;
    const prefix = `${heading}\n\n`;
    const content = prior.text.slice(prefix.length).replace(`${copy.lastCheckNote.trim()}\n\n`, '');
    const suffix = body.slice(slot.end);
    body = body.slice(0, slot.start) + prefix + copy.lastCheckNote.trim() + '\n\n' + content + (suffix ? '\n\n' : '') + suffix;
  }
  return body;
}
export async function upsertComment(github, { number, body, refusal = null, hasResults = false, oncePerPeriod = true, unchecked = null, preserveAgents = [], capacityRequest = null }) {
  const comment = await findOwnComment(github, number);
  const capacity = validCapacityRequest(capacityRequest) ? [capacityMarker(capacityRequest)] : [];
  if (!oncePerPeriod && !preserveAgents.length) {
    body = fitToLimit([MARKER, ...capacity, body.slice(MARKER.length).trimStart()]);
    if (comment) { await github.updateIssueComment(comment.id, body); return 'updated'; }
    await github.createIssueComment(number, body); return 'created';
  }
  if (hasResults && preserveAgents.length) body = keepBlockedResults(body, comment?.body, preserveAgents);
  const markers = refusalMarkers(comment?.body);
  // Keep the reason beside updated results in this same reply. A fully refused
  // repeat stays silent, even when the requested commit has changed.
  if (refusal && markers.includes(refusal)) {
    // A waiting promise must still be replaced when a retry reaches an already reported allowance.
    if (!hasResults && !comment.body.includes(CAPACITY_MARKER)) return 'unchanged';
  } else if (refusal) markers.push(refusal);
  // A request that checked nothing keeps the last results and says above them why it did not run.
  const earlier = !hasResults && unchecked ? earlierResults(comment?.body) : null;
  const visible = earlier ? [copy.title, `${LATEST_START}\n${unchecked}\n${LATEST_END}`, earlier].join('\n\n') : body.slice(MARKER.length).trimStart();
  // Keep period history when a successful check or another reply replaces the visible text.
  body = fitToLimit([MARKER, ...markers, ...capacity, visible]);
  if (comment) { await github.updateIssueComment(comment.id, body); return 'updated'; }
  await github.createIssueComment(number, body); return 'created';
}

/** Keep earlier findings, replacing this request's promise or one superseded by a newly accepted run. */
export async function stopCapacityComment(github, { number, request, message, supersedingRunId = undefined }) {
  const superseding = !request && /^[1-9][0-9]{0,19}$/.test(supersedingRunId);
  if (!validCapacityRequest(request) && !superseding) return;
  const comment = await findOwnComment(github, number);
  if (superseding) {
    request = comment?.body.split(CAPACITY_MARKER)[1]?.split(' -->')[0];
    if (!validCapacityRequest(request) || BigInt(request.split(':')[0]) >= BigInt(supersedingRunId)) return;
  }
  const marker = capacityMarker(request);
  if (!comment?.body.includes(marker)) return;
  const start = comment.body.indexOf(LATEST_START), end = comment.body.indexOf(LATEST_END);
  if (start < 0 || end <= start) return;
  const previousNotice = comment.body.slice(start + LATEST_START.length, end);
  const lastCheckNote = previousNotice.includes(copy.lastCheckNote.trim()) ? '\n\n' + copy.lastCheckNote.trim() : '';
  const body = comment.body.slice(0, start + LATEST_START.length) + '\n' + message + lastCheckNote + '\n' + comment.body.slice(end);
  await github.updateIssueComment(comment.id, body.replace(marker + '\n\n', ''));
}
