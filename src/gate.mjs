import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolveTarget } from './target.mjs';
import { createGitHub } from './github.mjs';
import { copy } from './copy.mjs';
// Replaced by the shared annotation module in Task 10.
const annotation = (kind, message) => process.stdout.write(`::${kind}::${String(message).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}\n`);
export async function gate({ env = process.env, github = undefined, annotate = annotation }) {
  let target, code = 0;
  try {
    const payload = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
    github ??= createGitHub({ apiUrl: env.GITHUB_API_URL, token: env.CF_ACTION_GITHUB_TOKEN, repo: env.GITHUB_REPOSITORY });
    target = await resolveTarget({ eventName: env.GITHUB_EVENT_NAME, payload, defaultBranch: payload.repository.default_branch, sha: env.GITHUB_SHA }, github);
    if (target.mode === 'invalid') { annotate('error', target.error); code = 1; }
    if (target.notice) annotate('notice', target.notice);
  } catch (error) {
    annotate('warning', copy.unexpected(error.message)); target = { mode: 'skip' };
  }
  const checkout = target.mode === 'daily' || (target.mode === 'pull_request' && target.skip === null);
  await appendFile(env.GITHUB_OUTPUT, `target=${JSON.stringify(target)}\ncheckout=${checkout}\nref=${checkout ? target.sha ?? target.headSha : ''}\n`);
  return code;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await gate({});
