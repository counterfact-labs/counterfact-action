import { copy } from './copy.mjs';
export async function resolveTarget({ eventName, payload, defaultBranch, sha }, github) {
  let number;
  if (eventName === 'schedule') return { mode: 'daily', branch: defaultBranch, sha };
  // The workflow's push trigger lists only its own file, so this runs the first check once setup lands.
  if (eventName === 'push') return payload.ref === `refs/heads/${defaultBranch}` ? { mode: 'daily', branch: defaultBranch, sha } : { mode: 'skip', notice: '' };
  if (eventName === 'workflow_dispatch') {
    const input = payload.inputs?.['pull-request'] ?? '';
    if (input === '') return { mode: 'daily', branch: defaultBranch, sha: await github.branchHeadSha(defaultBranch) };
    if (!/^[1-9][0-9]{0,9}$/.test(input)) return { mode: 'invalid', error: copy.prNumberInvalid };
    number = Number(input);
  } else if (eventName === 'issue_comment') {
    const comment = payload.comment;
    if (payload.action !== 'created' || comment?.user?.type === 'Bot' || comment?.body?.split(/\r?\n/)[0].trim() !== '/counterfact') return { mode: 'skip', notice: '' };
    if (!payload.issue?.pull_request) return { mode: 'skip', notice: copy.notPullRequest };
    const permission = await github.permission(comment.user.login);
    if (!['admin', 'maintain', 'write'].includes(permission)) return { mode: 'skip', notice: copy.notWriter(comment.user.login) };
    number = payload.issue.number;
  } else return { mode: 'skip', notice: copy.unsupportedEvent(eventName) };
  const pull = await github.getPull(number);
  if (!pull.open) return { mode: 'skip', notice: copy.prClosed(number) };
  return { mode: 'pull_request', number, headSha: pull.headSha, skip: pull.fork ? 'fork' : null };
}
