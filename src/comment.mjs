import { MARKER, fitToLimit } from './render.mjs';
import { refusalMarkers } from './refusal.mjs';
export async function findOwnComment(github, number) {
  return (await github.listIssueComments(number)).find(c => c.userType === 'Bot' && c.body.startsWith(MARKER)) ?? null;
}
export async function upsertComment(github, { number, body, refusal = null, hasResults = false, oncePerPeriod = true }) {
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
  // Keep period history when a successful check or another reply replaces the visible text.
  body = fitToLimit(markers.length ? [MARKER, ...markers, body.slice(MARKER.length).trimStart()] : [body]);
  if (comment) { await github.updateIssueComment(comment.id, body); return 'updated'; }
  await github.createIssueComment(number, body); return 'created';
}
