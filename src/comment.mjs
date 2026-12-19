import { MARKER } from './render.mjs';
export async function findOwnComment(github, number) {
  return (await github.listIssueComments(number)).find(c => c.userType === 'Bot' && c.body.startsWith(MARKER)) ?? null;
}
export async function upsertComment(github, { number, body }) {
  const comment = await findOwnComment(github, number);
  if (comment) { await github.updateIssueComment(comment.id, body); return 'updated'; }
  await github.createIssueComment(number, body); return 'created';
}
