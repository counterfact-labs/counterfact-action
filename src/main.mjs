import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createGitHub } from './github.mjs';
import { CLI_PACKAGE } from './cli.mjs';
import { run } from './run.mjs';
import { annotate, failureDetail } from './annotate.mjs';
import { copy } from './copy.mjs';
import { createRedactor, reportTokens } from './redact.mjs';
import { toInertText } from './inert.mjs';
export async function main(env = process.env) {
  try {
    const target = JSON.parse(env.CF_ACTION_TARGET);
    return await run({ env, target, readFile, github: createGitHub({ apiUrl: env.GITHUB_API_URL, token: env.CF_ACTION_GITHUB_TOKEN, repo: env.GITHUB_REPOSITORY }), cli: { command: ['npx', '--yes', CLI_PACKAGE], resolve: ['npx', '--yes', '--package', CLI_PACKAGE, '--call', 'true'] }, tempDir: env.RUNNER_TEMP });
  } catch (error) {
    annotate('log', failureDetail('start', error));
    const redact = createRedactor(reportTokens(env));
    const message = redact(copy.unexpected(error.message));
    annotate('warning', message);
    if (env.GITHUB_STEP_SUMMARY) try { await appendFile(env.GITHUB_STEP_SUMMARY, toInertText(message) + '\n'); }
    catch (summaryError) { annotate('log', failureDetail('start_summary', summaryError)); }
    return 0;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
