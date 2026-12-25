import { readFile as fsReadFile, appendFile as fsAppendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { copy, pacificDate } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { loadConfig, assertFilesExist, ConfigError } from './config.mjs';
import { changedAgents } from './changes.mjs';
import { expandAgentFiles } from './expand.mjs';
import { writeProposal, cliArgs, runCli, classify, cliEnvironment, CLI_VERSION } from './cli.mjs';
import { withRetry } from './retry.mjs';
import { renderComment, plainNotChecked, uncheckedNotice, renderConfigErrorComment, configErrorNotice, renderForkComment, renderNotChangedComment, renderNotConnectedComment, codeText } from './render.mjs';
import { upsertComment } from './comment.mjs';
import { refusalMarker } from './refusal.mjs';
import { findIssue, publishIssue, publishConnectIssue, renderIssue } from './issue.mjs';
import { resolveCredential, OidcPermissionError } from './oidc.mjs';
import { annotate as productionAnnotate, failureDetail } from './annotate.mjs';

// Installing the pinned CLI is checked once, so a version npm cannot provide fails the job instead of reading as an outage.
async function resolveCli(cli, env) {
  for (const delay of [15_000, 30_000, null]) {
    const raw = await runCli({ command: cli.resolve, spawn: cli.spawn, args: [], env, cwd: cli.tempDir, timeoutMs: 300_000 });
    if (raw.exitCode === 0 && !raw.timedOut) return true;
    if (delay !== null) await cli.sleep(delay);
  }
  return false;
}

export async function run(deps) {
  const { target } = deps;
  if (target.mode === 'skip') return 0;
  const { env = process.env, github, cli, tempDir, now = Date.now, sleep = delay, readFile = fsReadFile, exists = existsSync } = deps;
  const oncePerPeriod = env.CF_ACTION_RUNOUT_ONCE !== 'false';
  const deadline = now() + 25 * 60_000;
  const tokens = [env.CF_ACTION_TOKEN, env.CF_ACTION_GITHUB_TOKEN].filter(Boolean);
  const mask = deps.mask ?? (value => process.stdout.write(`::add-mask::${value}\n`));
  const summary = async text => { if (env.GITHUB_STEP_SUMMARY) try { await (deps.appendFile ?? fsAppendFile)(env.GITHUB_STEP_SUMMARY, `${redact(text)}\n`); } catch { /* eslint-disable-line no-restricted-syntax -- A summary is a convenience; its loss must not hide the annotation. */ } };
  const redact = value => tokens.flatMap(token => [token, toInertText(token), codeText(token)]).reduce((text, token) => text.replaceAll(token, '[redacted]'), String(value));
  const redactTree = value => typeof value === 'string' ? redact(value) : Array.isArray(value) ? value.map(redactTree) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redactTree(entry)])) : value;
  const annotate = (kind, text) => (deps.annotate ?? productionAnnotate)(kind, redact(text));
  async function comment(body, refusal = null, hasResults = false, unchecked = null) {
    try { await upsertComment(github, { number: target.number, body: redact(body), refusal, hasResults, oncePerPeriod, unchecked: unchecked === null ? null : redact(unchecked) }); return 0; }
    catch (error) {
      if (error.status === 403) { annotate('error', copy.commentPermission); return 1; }
      annotate('debug', failureDetail('comment', error));
      annotate('warning', copy.commentFailed(error.message)); return 0;
    }
  }
  try {
    if (target.mode === 'invalid') { annotate('error', target.error); return 1; }
    if (target.mode === 'pull_request' && target.skip === 'fork') { annotate('notice', copy.fork); return await comment(renderForkComment()); }
    const { agents } = await loadConfig(env.GITHUB_WORKSPACE, readFile, env);
    const daily = target.mode === 'daily';
    const selected = daily ? agents : changedAgents(agents, await github.listPullFiles(target.number));
    if (!daily && !selected.length) { annotate('notice', copy.noAgentFiles); return await comment(renderNotChangedComment(target.headSha.slice(0, 7))); }
    assertFilesExist(selected, env.GITHUB_WORKSPACE, exists);
    const proposals = [];
    for (const [index, agent] of selected.entries()) {
      const files = await expandAgentFiles(agent, env.GITHUB_WORKSPACE);
      proposals.push({ files, path: await writeProposal(agent, index, tempDir, env.GITHUB_WORKSPACE, files) });
    }
    const hasFiles = proposals.some(proposal => proposal.files.length);
    let credential;
    try { credential = hasFiles ? await resolveCredential(env, { fetch: deps.fetch }) : { status: 'empty', source: 'none' }; }
    catch (error) {
      if (error instanceof OidcPermissionError) { annotate('error', copy.idTokenPermission); return 1; }
      annotate('debug', failureDetail('sign_in', error));
      annotate('warning', copy.signInUnavailable(error.message)); return 0;
    }
    if (credential.status === 'not_connected') {
      const url = credential.connectUrl;
      annotate('notice', copy.notConnectedNotice(url));
      await summary(copy.notConnected(url));
      if (!daily) return await comment(renderNotConnectedComment(url));
      try { await publishConnectIssue(github, url, oncePerPeriod); }
      catch (error) {
        if (error.status === 403) { annotate('error', copy.issuePermission); return 1; }
        annotate('debug', failureDetail('connect_issue', error));
        annotate('warning', copy.issueFailed(target.branch, error.message));
      }
      return 0;
    }
    if (credential.source === 'oidc') { mask(credential.token); tokens.push(credential.token); }
    const payload = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
    const branch = daily ? target.branch : payload.repository.default_branch;
    const mode = daily ? { recordBaseline: branch } : { baseline: branch };
    const childEnv = cliEnvironment(credential.source === 'oidc' ? { ...env, CF_ACTION_TOKEN: credential.token } : env);
    if (hasFiles && cli.resolve && !await resolveCli({ ...cli, tempDir, sleep }, childEnv)) { annotate('error', copy.cliUnavailable(CLI_VERSION)); return 1; }
    const reports = [];
    let refused, refusedAt = null;
    for (const [index, agent] of selected.entries()) {
      const timeLimit = { kind: 'service', message: copy.runTimeLimit(agent.name), retryable: false };
      let outcome = refused, startedAt = refusedAt;
      if (!proposals[index].files.length) { outcome = { kind: 'empty' }; startedAt = new Date(now()).toISOString(); }
      if (!outcome) {
        const proposalPath = proposals[index].path;
        outcome = await withRetry(async () => {
          const remaining = deadline - now();
          if (remaining <= 0) return timeLimit;
          startedAt = new Date(now()).toISOString();
          const raw = await runCli({ command: cli.command, spawn: cli.spawn, args: cliArgs({ workspace: env.GITHUB_WORKSPACE, proposalPath, mode }), env: childEnv, cwd: tempDir, timeoutMs: Math.min(900_000, remaining) });
          if (raw.timedOut && remaining < 900_000) return timeLimit;
          const classified = classify(raw);
          if (classified.kind === 'service' && !raw.timedOut) annotate('debug', failureDetail('analysis', { code: raw.spawnError }, { exitCode: raw.exitCode ?? undefined }));
          return classified.kind === 'service' && now() >= deadline ? timeLimit : classified;
        }, { now, sleep: milliseconds => sleep(Math.min(milliseconds, Math.max(0, deadline - now()))) });
      }
      if (outcome.kind === 'out_of_runs') { refused = outcome; refusedAt = startedAt; annotate('warning', copy.outOfRunsWarning(agent.name, oncePerPeriod ? plainNotChecked(outcome) : outcome.legacyWarningMessage)); }
      if (outcome.kind === 'service') annotate('warning', outcome === timeLimit ? outcome.message : outcome.unreadableField ? copy.resultUnreadable(agent.name, outcome.unreadableField) : copy.unavailableWarning(agent.name, outcome.message));
      if (outcome.kind === 'input') annotate('error', copy.cliInputError(agent.name, outcome.message));
      if (outcome.kind === 'empty' || (outcome.kind === 'ok' && outcome.result.analyzedFiles?.length === 0)) annotate('notice', copy.agentNoFiles(agent.name));
      else if (daily && outcome.kind === 'ok') {
        const notice = { recorded: copy.baselineRecorded, superseded: copy.baselineSuperseded, unchanged: (_branch, name) => copy.baselineUnchanged(name) }[outcome.result.comparison];
        if (notice) annotate('notice', notice(branch, agent.name));
      }
      reports.push({ name: agent.name, outcome, startedAt, sha: daily ? target.sha : target.headSha, staleBaseline: null });
    }
    const inputFailed = reports.some(r => r.outcome.kind === 'input');
    if (daily) {
      try {
        const previous = await findIssue(github);
        const body = renderIssue({ previousBody: previous?.body ?? null, branch: redact(branch), date: pacificDate(new Date(now()).toISOString()), agents: redactTree(reports), now: now(), oncePerPeriod });
        const clean = reports.every(r => r.outcome.kind === 'ok' || r.outcome.kind === 'empty');
        await publishIssue(github, { previous, body: body === null ? null : redact(body), clean, runsExhausted: refused?.runsExhausted ?? false, oncePerPeriod });
      } catch (error) {
        if (error.status === 403) { annotate('error', copy.issuePermission); return 1; }
        annotate('debug', failureDetail('daily_issue', error));
        annotate('warning', copy.issueFailed(branch, error.message));
      }
      return inputFailed ? 1 : 0;
    }
    let mainHead;
    for (const report of reports) {
      if (report.outcome.kind !== 'ok' || report.outcome.result.comparison !== 'compared' || !report.outcome.result.baseline?.commit) continue;
      if (now() >= deadline) break;
      const commit = report.outcome.result.baseline.commit;
      mainHead ??= await github.branchHeadSha(branch);
      if (commit !== mainHead) {
        const comparison = await github.compareFiles(commit, mainHead);
        const agent = selected.find(a => a.name === report.name);
        if (!comparison.complete || changedAgents([agent], comparison.files).length) report.staleBaseline = { commit };
      }
    }
    const hasResults = reports.some(report => report.outcome.kind === 'ok' || report.outcome.kind === 'empty');
    // Add stored period markers before shortening the reply, so omissions are counted once.
    const commentOptions = { shortSha: target.headSha.slice(0, 7), branch: redact(branch), agents: redactTree(reports), oncePerPeriod, hasResults, limit: Infinity };
    const commentFailed = await comment(renderComment(commentOptions), oncePerPeriod && refused ? refusalMarker(refused, null, now()) : null, hasResults,
      hasResults ? null : uncheckedNotice(redactTree(reports)));
    const newCount = reports.reduce((n, r) => n + (r.outcome.kind === 'ok' && r.outcome.result.comparison === 'compared' ? r.outcome.result.newFindings.length : 0), 0);
    const failOnNew = env.CF_ACTION_FAIL_ON_NEW === 'true' && newCount > 0;
    if (failOnNew) annotate('error', copy.failOnNew(newCount));
    return inputFailed || commentFailed || failOnNew ? 1 : 0;
  } catch (error) {
    if (error instanceof ConfigError) {
      if (error.cause instanceof Error) annotate('debug', failureDetail('agent_files', error.cause));
      annotate('error', error.message);
      // A requested check runs outside the pull request's checks, so its reply is the only place the requester sees the problem.
      if (target.mode === 'pull_request') await comment(renderConfigErrorComment(error.message), null, false, configErrorNotice(error.message));
      return 1;
    }
    annotate('debug', failureDetail('run', error));
    annotate('warning', copy.unexpected(error.message)); return 0;
  }
}
