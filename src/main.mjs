import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createGitHub } from './github.mjs';
import { CLI_PACKAGE } from './cli.mjs';
import { run } from './run.mjs';
import { annotate, failureDetail } from './annotate.mjs';
import { copy } from './copy.mjs';
export async function main(env = process.env) {
  try {
    const target = JSON.parse(env.CF_ACTION_TARGET);
    return await run({ env, target, readFile, github: createGitHub({ apiUrl: env.GITHUB_API_URL, token: env.CF_ACTION_GITHUB_TOKEN, repo: env.GITHUB_REPOSITORY }), cli: { command: ['npx', '--yes', CLI_PACKAGE], resolve: ['npx', '--yes', '--package', CLI_PACKAGE, '--call', 'true'] }, tempDir: env.RUNNER_TEMP });
  } catch (error) {
    annotate('debug', failureDetail('start', error));
    let message = error.message;
    for (const token of [env.CF_ACTION_TOKEN, env.CF_ACTION_GITHUB_TOKEN].filter(Boolean)) message = message.replaceAll(token, '[redacted]');
    annotate('warning', copy.unexpected(message)); return 0;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
