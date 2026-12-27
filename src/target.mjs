import { retryGitHub } from './request.mjs';
import { copy } from './copy.mjs';
export async function resolveTarget({ eventName, payload, defaultBranch, sha, sleep = undefined }, github) {
  let number;
  if (eventName === 'schedule') return { mode: 'daily', branch: defaultBranch, sha };
  if (eventName === 'pull_request') {
    const pull = payload.pull_request;
    if (!['opened', 'reopened'].includes(payload.action)) return { mode: 'skip', notice: copy.unsupportedEvent(eventName) };
    if (!pull?.head?.repo?.full_name || pull.head.repo.full_name !== pull.base?.repo?.full_name) return { mode: 'skip', notice: '' };
    // GitHub's event payload has no filenames. A failed lookup must not silently bypass setup validation.
    const files = await retryGitHub(() => github.listPullFiles(pull.number), sleep).catch(() => null);
    if (files === null) return { mode: 'skip', setupValidationUnavailable: true, number: pull.number, headSha: pull.head.sha };
    return files.some(path => path === 'counterfact.yml' || path === '.github/workflows/counterfact.yml')
      ? { mode: 'skip', setupPrOpened: true, number: pull.number, headSha: pull.head.sha } : { mode: 'skip', notice: copy.unsupportedEvent(eventName) };
  }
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
  if (!pull.open) return { mode: 'skip', reason: 'closed', notice: copy.prClosed(number) };
  return { mode: 'pull_request', number, headSha: pull.headSha, skip: pull.fork ? 'fork' : null };
}
