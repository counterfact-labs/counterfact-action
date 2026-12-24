import { MARKER, fitToLimit } from './render.mjs';
import { refusalMarkers } from './refusal.mjs';
import { copy } from './copy.mjs';
export async function findOwnComment(github, number) {
  return (await github.listIssueComments(number)).find(c => c.userType === 'Bot' && c.body.startsWith(MARKER)) ?? null;
}
const LATEST_START = '<!-- counterfact-action:latest -->';
const LATEST_END = '<!-- /counterfact-action:latest -->';
const CHECKED = copy.checkedCommit('').split('`')[0];
// The visible results of an earlier check in this reply, without its markers or an earlier unchecked notice.
function earlierResults(body) {
  let rest = (body ?? '').slice(MARKER.length).replace(/^(?:\s*<!-- counterfact-action:refusal:[A-Za-z0-9_-]+ -->)*\s*/, '');
  if (!rest.startsWith(copy.title)) return null;
  rest = rest.slice(copy.title.length).trimStart();
  if (rest.startsWith(LATEST_START)) {
    const end = rest.indexOf(LATEST_END);
    if (end < 0) return null;
    rest = rest.slice(end + LATEST_END.length).trimStart();
  }
  return rest.startsWith(CHECKED) ? rest : null;
}
export async function upsertComment(github, { number, body, refusal = null, hasResults = false, oncePerPeriod = true, unchecked = null }) {
  const comment = await findOwnComment(github, number);
  if (!oncePerPeriod) {
    body = fitToLimit([body]);
    if (comment) { await github.updateIssueComment(comment.id, body); return 'updated'; }
    await github.createIssueComment(number, body); return 'created';
  }
  const markers = refusalMarkers(comment?.body);
  // Keep the reason beside updated results in this same reply. A fully refused
  // repeat stays silent, even when the requested commit has changed.
  if (refusal && markers.includes(refusal)) {
    if (!hasResults) return 'unchanged';
  } else if (refusal) markers.push(refusal);
  // A request that checked nothing keeps the last results and says above them why it did not run.
  const earlier = !hasResults && unchecked ? earlierResults(comment?.body) : null;
  const visible = earlier ? [copy.title, `${LATEST_START}\n${unchecked}\n${LATEST_END}`, earlier].join('\n\n') : body.slice(MARKER.length).trimStart();
  // Keep period history when a successful check or another reply replaces the visible text.
  body = fitToLimit([MARKER, ...markers, visible]);
  if (comment) { await github.updateIssueComment(comment.id, body); return 'updated'; }
  await github.createIssueComment(number, body); return 'created';
}
