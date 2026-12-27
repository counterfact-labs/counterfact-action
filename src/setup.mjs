import { appendFile } from 'node:fs/promises';
import { parseConfig, assertFilesExist, ConfigError } from './config.mjs';
import { copy } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { upsertComment } from './comment.mjs';
import { failureDetail } from './annotate.mjs';
import { retryGitHub } from './request.mjs';
import { createRedactor, reportTokens } from './redact.mjs';
import { expandAgentFiles } from './expand.mjs';
import { GitHubDirectoryLimitError } from './github.mjs';

// Read the accepted commit through GitHub. Setup never checks out or executes PR code.
export async function validateSetup({ env, target, github, annotate, sleep }) {
  let problem, unavailable = false;
  const redact = createRedactor(reportTokens(env));
  const read = operation => retryGitHub(operation, sleep);
  try {
    if (target.setupValidationUnavailable) throw Error(copy.setupUnavailable);
    let text;
    try { text = await read(() => github.getFileContent('counterfact.yml', target.headSha)); }
    catch (error) { if (error.status === 404) throw new ConfigError(copy.configMissing); throw error; }
    const entries = new Map();
    // Parse once to discover normalized paths, then apply the same stat rule as a real check.
    // A role-less path may be a folder; GitHub determines that before final parsing.
    const paths = new Set();
    const discovered = parseConfig(text, '/', env, path => { paths.add(path.slice(1)); return { isDirectory: () => true }; });
    for (const agent of discovered.agents) for (const file of agent.files) paths.add(file.path);
    for (const path of paths) {
      try { entries.set(path, await read(() => github.statPath(path, target.headSha))); }
      catch (error) { if (error.status !== 404) throw error; }
    }
    const stat = path => {
      const entry = entries.get(path.replace(/^\//, ''));
      if (!entry) throw Object.assign(Error('Missing path'), { code: 'ENOENT' });
      return entry;
    };
    const { agents } = parseConfig(text, '/', env, stat);
    assertFilesExist(agents, '/', path => entries.has(String(path).slice(1)), stat);
    if (env.CF_CI_FILE_PICKING !== '0') for (const agent of agents) await expandAgentFiles(agent, '/', {
      lstat: async path => read(() => github.statPath(String(path).slice(1), target.headSha, false)),
      readdir: async path => read(() => github.listDirectory(String(path).slice(1), target.headSha)),
    });
  } catch (error) {
    annotate('log', failureDetail('setup', error));
    const directoryLimit = error instanceof GitHubDirectoryLimitError ? error : error.cause instanceof GitHubDirectoryLimitError ? error.cause : null;
    unavailable = !directoryLimit && (!(error instanceof ConfigError) || Boolean(error.cause instanceof Error && !('code' in error.cause && error.cause.code === 'ENOENT') && !('status' in error.cause && error.cause.status === 404)));
    problem = unavailable ? copy.setupUnavailable : redact(directoryLimit?.message ?? error.message);
    annotate('error', problem);
  }
  const message = unavailable ? copy.setupUnavailable : problem ? [copy.setupInvalid, toInertText(problem)].join('\n\n') : copy.setupValid;
  if (env.GITHUB_STEP_SUMMARY) try { await appendFile(env.GITHUB_STEP_SUMMARY, `${message}\n`); }
  catch (error) { annotate('log', failureDetail('setup_summary', error)); }
  try { await retryGitHub(() => upsertComment(github, { number: target.number, body: [copy.marker, copy.title, redact(message)].join('\n\n'), unchecked: redact(message) + '\n\n' + copy.lastCheckNote.trim() }), sleep); }
  catch (error) {
    annotate('log', failureDetail('setup_comment', error));
    const failure = error.status === 403 ? copy.commentPermission : copy.setupCommentFailed;
    annotate('error', failure);
    if (env.GITHUB_STEP_SUMMARY) try { await appendFile(env.GITHUB_STEP_SUMMARY, failure + '\n'); }
    catch (summaryError) { annotate('log', failureDetail('setup_summary', summaryError)); }
    return 1;
  }
  return problem || unavailable ? 1 : 0;
}
