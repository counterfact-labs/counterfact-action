import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolveTarget } from './target.mjs';
import { createGitHub } from './github.mjs';
import { copy } from './copy.mjs';
import { annotate as annotation, failureDetail } from './annotate.mjs';
import { run } from './run.mjs';
import { reportSetupPrOpened } from './oidc.mjs';
export async function gate({ env = process.env, github = undefined, annotate = annotation, fetch = globalThis.fetch }) {
  let target, code = 0;
  const mode = env.CF_ACTION_MODE ?? 'check';
  try {
    if (!['check', 'gate'].includes(mode)) target = { mode: 'invalid', error: copy.modeInvalid };
    else {
      const payload = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
      github ??= createGitHub({ apiUrl: env.GITHUB_API_URL, token: env.CF_ACTION_GITHUB_TOKEN, repo: env.GITHUB_REPOSITORY });
      target = await resolveTarget({ eventName: env.GITHUB_EVENT_NAME, payload, defaultBranch: payload.repository.default_branch, sha: env.GITHUB_SHA }, github);
    }
    if (mode === 'gate' && target.setupPrOpened && env.CF_SETUP_PR_REPORT !== '0') await reportSetupPrOpened(env, { fetch });
    if (target.mode === 'invalid') { annotate('error', target.error); code = 1; }
    if (target.notice) annotate('notice', target.notice);
    // Fork replies stay outside check concurrency and use the existing reporting policy.
    if (mode === 'gate' && target.mode === 'pull_request' && target.skip === 'fork') code = await run({ env, target, github, annotate });
  } catch (error) {
    annotate('log', failureDetail('gate', error));
    annotate('warning', copy.unexpected(error.message)); target = { mode: 'skip' };
  }
  const allowed = target.mode === 'daily' || (target.mode === 'pull_request' && target.skip === null);
  const checkout = mode !== 'gate' && allowed;
  await appendFile(env.GITHUB_OUTPUT, `allowed=${allowed}\nkind=${target.mode}\npull-request=${allowed && target.mode === 'pull_request' ? target.number : ''}\ntarget=${JSON.stringify(target)}\ncheckout=${checkout}\nref=${checkout ? target.sha ?? target.headSha : ''}\n`);
  return code;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await gate({});
