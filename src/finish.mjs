import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createGitHub } from './github.mjs';
import { stopRunningComment } from './comment.mjs';
import { retryGitHub } from './request.mjs';
import { copy } from './copy.mjs';
import { annotate as annotation, failureDetail } from './annotate.mjs';
import { createRedactor, reportTokens } from './redact.mjs';

// This entry point has no npm dependencies, so it can also follow a failed install.
export async function finish({ env = process.env, github = undefined, annotate = annotation, sleep = undefined, number = undefined, message = copy.runningStopped } = {}) {
  if (env.CF_ACTION_RUNNING_COMMENT === 'false' || env.GITHUB_EVENT_NAME !== 'issue_comment') return 0;
  const redact = createRedactor(reportTokens(env));
  try {
    number ??= JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8')).issue?.number;
    github ??= createGitHub({ apiUrl: env.GITHUB_API_URL, token: env.CF_ACTION_GITHUB_TOKEN, repo: env.GITHUB_REPOSITORY });
    if (await retryGitHub(() => stopRunningComment(github, { number, env, message }), sleep)) {
      if (env.GITHUB_STEP_SUMMARY) try { await appendFile(env.GITHUB_STEP_SUMMARY, message + '\n'); }
      catch (summaryError) { annotate('log', failureDetail('cleanup_summary', summaryError)); }
    }
    return 0;
  } catch (error) {
    annotate('log', failureDetail('running_cleanup', error));
    annotate('warning', redact(copy.runningCleanupFailed));
    if (env.GITHUB_STEP_SUMMARY) try { await appendFile(env.GITHUB_STEP_SUMMARY, copy.runningCleanupFailed + '\n'); }
    catch (summaryError) { annotate('log', failureDetail('cleanup_summary', summaryError)); }
    return 0;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await finish();
