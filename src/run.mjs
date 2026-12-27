import { readFile as fsReadFile, appendFile as fsAppendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { copy, pacificDate } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { loadConfig, assertFilesExist, ConfigError } from './config.mjs';
import { changedAgents } from './changes.mjs';
import { expandAgentFiles } from './expand.mjs';
import { writeProposal, cliArgs, runCli, classify, cliEnvironment, CLI_VERSION } from './cli.mjs';
import { withRetry, REPORTING_MARGIN_MS } from './retry.mjs';
import { dispatchCapacityRetry, capacityAttempt } from './dispatch.mjs';
import { validCapacityRequest } from './request.mjs';
import { renderComment, plainNotChecked, uncheckedNotice, renderConfigErrorComment, configErrorNotice, renderForkComment, renderNotChangedComment, renderNotConnectedComment, codeText } from './render.mjs';
import { upsertComment, stopCapacityComment } from './comment.mjs';
import { refusalMarker } from './refusal.mjs';
import { findIssue, publishIssue, publishConnectIssue, renderIssue } from './issue.mjs';
import { resolveCredential, OidcPermissionError } from './oidc.mjs';
import { annotate as productionAnnotate, failureDetail } from './annotate.mjs';

// Installing the pinned CLI is checked once, so a version npm cannot provide fails the job instead of reading as an outage.
async function resolveCli(cli, env, deadline, now) {
  for (const delay of [15_000, 30_000, null]) {
    const remaining = deadline - REPORTING_MARGIN_MS - now();
    if (remaining <= 0) return 'budget';
    const raw = await runCli({ command: cli.resolve, spawn: cli.spawn, args: [], env, cwd: cli.tempDir, timeoutMs: Math.min(300_000, remaining) });
    if (raw.exitCode === 0 && !raw.timedOut) return 'ready';
    if (raw.timedOut && remaining < 300_000) return 'budget';
    if (delay !== null && now() + delay < deadline - REPORTING_MARGIN_MS) await cli.sleep(delay);
    else return now() >= deadline - REPORTING_MARGIN_MS ? 'budget' : 'failed';
  }
  return 'failed';
}

export async function run(deps) {
  const { target } = deps;
  if (target.mode === 'skip') return 0;
  const { env = process.env, github, cli, tempDir, now = Date.now, sleep = delay, readFile = fsReadFile, exists = existsSync } = deps;
  const oncePerPeriod = env.CF_ACTION_RUNOUT_ONCE !== 'false';
  const capacityWaiting = env.CF_ACTION_CAPACITY_WAIT !== 'false';
  const deadline = now() + 25 * 60_000;
  const analysisDeadline = deadline - (capacityWaiting ? REPORTING_MARGIN_MS : 0);
  let capacityRequest, retryRequest;
  const tokens = [env.CF_ACTION_TOKEN, env.CF_ACTION_GITHUB_TOKEN].filter(Boolean);
  const mask = deps.mask ?? (value => process.stdout.write(`::add-mask::${value}\n`));
  const summary = async text => { if (env.GITHUB_STEP_SUMMARY) try { await (deps.appendFile ?? fsAppendFile)(env.GITHUB_STEP_SUMMARY, `${redact(text)}\n`); } catch { /* eslint-disable-line no-restricted-syntax -- A summary is a convenience; its loss must not hide the annotation. */ } };
  const redact = value => tokens.flatMap(token => [token, toInertText(token), codeText(token)]).reduce((text, token) => text.replaceAll(token, '[redacted]'), String(value));
  const redactTree = value => typeof value === 'string' ? redact(value) : Array.isArray(value) ? value.map(redactTree) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redactTree(entry)])) : value;
  const annotate = (kind, text) => (deps.annotate ?? productionAnnotate)(kind, redact(text));
  async function comment(body, refusal = null, hasResults = false, unchecked = null, preserveAgents = []) {
    try { await upsertComment(github, { number: target.number, body: redact(body), refusal, hasResults, oncePerPeriod, preserveAgents, capacityRequest, unchecked: unchecked === null ? null : redact(unchecked) }); return 0; }
    catch (error) {
      if (error.status === 403) { annotate('error', copy.commentPermission); return 1; }
      annotate('log', failureDetail('comment', error));
      annotate('warning', copy.commentFailed(error.message)); return 0;
    }
  }
  async function stopRetry(message, supersedingRunId = undefined) {
    if (!retryRequest && !supersedingRunId) return 0;
    try { await stopCapacityComment(github, { number: target.number, request: retryRequest, message, supersedingRunId }); return 0; }
    catch (error) {
      if (error.status === 403) { annotate('error', copy.commentPermission); return 1; }
      annotate('log', failureDetail('capacity_comment', error));
      annotate('warning', copy.commentFailed(error.message)); return 0;
    }
  }
  try {
    if (target.mode === 'invalid') { annotate('error', target.error); return 1; }
    if (target.mode === 'pull_request' && target.skip === 'fork') { annotate('notice', copy.fork); return await comment(renderForkComment()); }
    const payload = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
    if (target.mode === 'pull_request' && env.GITHUB_EVENT_NAME === 'workflow_dispatch' && capacityAttempt(payload.inputs) > 0 && validCapacityRequest(payload.inputs?.['capacity-request'])) retryRequest = payload.inputs['capacity-request'];
    if (target.mode === 'pull_request' && !retryRequest && await stopRetry(copy.capacityRetrySuperseded, env.GITHUB_RUN_ID)) return 1;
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
    const retryOptions = { now, sleep, deadline, enabled: capacityWaiting, random: deps.random, onWait: async milliseconds => {
      const message = copy.capacityWaiting(Math.ceil(milliseconds / 1000));
      annotate('log', message);
      await summary(message);
    } };
    let credential, waitingForCapacity, lastSignInCapacity;
    try { credential = hasFiles ? await withRetry(async () => {
      try { return await resolveCredential(env, { fetch: deps.fetch, ...(capacityWaiting ? { deadline: analysisDeadline, now } : {}) }); }
      catch (error) {
        if (capacityWaiting && lastSignInCapacity && now() >= analysisDeadline) return lastSignInCapacity;
        if (!capacityWaiting || !error.retryable) throw error;
        annotate('log', failureDetail('sign_in', error));
        annotate('log', `Counterfact sign-in: HTTP ${error.status}: ${error.message}`);
        lastSignInCapacity = { kind: 'service', retryable: true, message: '', retryAfterSeconds: error.retryAfterSeconds };
        return lastSignInCapacity;
      }
    }, retryOptions) : { status: 'empty', source: 'none' }; }
    catch (error) {
      const stopped = await stopRetry(copy.capacityRetrySignInFailed);
      if (error instanceof OidcPermissionError) { annotate('error', copy.idTokenPermission); return 1; }
      annotate('log', failureDetail('sign_in', error));
      annotate('warning', copy.signInUnavailable(error.message)); return stopped;
    }
    if (credential.kind === 'service') { waitingForCapacity = credential; credential = { status: 'waiting', source: 'none' }; }
    if (credential.status === 'not_connected') {
      const url = credential.connectUrl;
      annotate('notice', copy.notConnectedNotice(url));
      await summary(copy.notConnected(url));
      if (!daily) return await comment(renderNotConnectedComment(url));
      try { await publishConnectIssue(github, url, oncePerPeriod); }
      catch (error) {
        if (error.status === 403) { annotate('error', copy.issuePermission); return 1; }
        annotate('log', failureDetail('connect_issue', error));
        annotate('warning', copy.issueFailed(target.branch, error.message));
      }
      return 0;
    }
    if (credential.source === 'oidc') { mask(credential.token); tokens.push(credential.token); }
    const branch = daily ? target.branch : payload.repository.default_branch;
    const mode = daily ? { recordBaseline: branch } : { baseline: branch };
    const childEnv = cliEnvironment(credential.source === 'oidc' ? { ...env, CF_ACTION_TOKEN: credential.token } : env);
    if (hasFiles && !waitingForCapacity && cli.resolve) {
      const installation = await resolveCli({ ...cli, tempDir, sleep }, childEnv, capacityWaiting ? deadline : Infinity, now);
      if (installation === 'budget') waitingForCapacity = lastSignInCapacity;
      if (installation === 'failed') { await stopRetry(copy.capacityRetryCliUnavailable); annotate('error', copy.cliUnavailable(CLI_VERSION)); return 1; }
    }
    const reports = [];
    let refused, refusedAt = null;
    for (const [index, agent] of selected.entries()) {
      const timeLimit = { kind: 'service', message: copy.runTimeLimit(agent.name), retryable: false, budgetExhausted: true };
      let outcome = refused ?? waitingForCapacity, startedAt = refusedAt;
      if (!proposals[index].files.length) { outcome = { kind: 'empty' }; startedAt = new Date(now()).toISOString(); }
      if (!outcome && now() >= analysisDeadline) outcome = timeLimit;
      if (!outcome) {
        const proposalPath = proposals[index].path;
        outcome = await withRetry(async () => {
          const remaining = analysisDeadline - now();
          if (remaining <= 0) return timeLimit;
          startedAt = new Date(now()).toISOString();
          const raw = await runCli({ command: cli.command, spawn: cli.spawn, args: cliArgs({ workspace: env.GITHUB_WORKSPACE, proposalPath, mode }), env: childEnv, cwd: tempDir, timeoutMs: Math.min(900_000, remaining) });
          const classified = classify(raw, { capacityWaiting });
          for (const line of raw.stderr.split(/\r\n|\r|\n/)) if (line) annotate('log', line);
          if (classified.kind !== 'ok') {
            const code = raw.timedOut ? 'timed_out' : raw.spawnError ?? ('code' in classified ? classified.code : undefined) ?? 'unreadable_output';
            annotate('log', failureDetail('analysis', { code: raw.spawnError }, { exitCode: raw.exitCode ?? undefined }));
            annotate('log', `Counterfact analysis: code=${/^[A-Za-z0-9_]{1,64}$/.test(code) ? code : 'unknown'} reason=${'message' in classified ? classified.message : copy.unreadableOutput}`);
          }
          if (raw.timedOut && remaining < 900_000) return timeLimit;
          if (!capacityWaiting && classified.kind === 'service' && now() >= deadline) return timeLimit;
          return classified;
        }, retryOptions);
        if (capacityWaiting && outcome.kind === 'service' && outcome.retryable && outcome.capacity !== false) waitingForCapacity = outcome;
      }
      if (outcome.kind === 'out_of_runs') { refused = outcome; refusedAt = startedAt; annotate('warning', copy.outOfRunsWarning(agent.name, oncePerPeriod ? plainNotChecked(outcome) : outcome.legacyWarningMessage)); }
      if (outcome.kind === 'service' && (!capacityWaiting || !outcome.retryable || outcome.capacity === false)) annotate('warning', outcome === timeLimit ? outcome.message : outcome.unreadableField ? copy.resultUnreadable(agent.name, outcome.unreadableField) : copy.unavailableWarning(agent.name, outcome.message));
      if (outcome.kind === 'input') annotate('error', copy.cliInputError(agent.name, outcome.message));
      if (outcome.kind === 'empty' || (outcome.kind === 'ok' && outcome.result.analyzedFiles?.length === 0)) annotate('notice', copy.agentNoFiles(agent.name));
      else if (daily && outcome.kind === 'ok') {
        const notice = { recorded: copy.baselineRecorded, superseded: copy.baselineSuperseded, unchanged: (_branch, name) => copy.baselineUnchanged(name) }[outcome.result.comparison];
        if (notice) annotate('notice', notice(branch, agent.name));
      }
      reports.push({ name: agent.name, outcome, startedAt, sha: daily ? target.sha : target.headSha, staleBaseline: null });
    }
    if (capacityWaiting && waitingForCapacity) {
      // Repeating the whole batch could charge again for a completed or ambiguous analysis.
      const safeToDispatch = reports.every(report => (report.outcome === waitingForCapacity && report.outcome.dispatchSafe !== false) || report.outcome.kind === 'empty');
      const deferred = safeToDispatch ? await dispatchCapacityRetry({ env, github, target, payload, outcome: waitingForCapacity, now: now() }) : { message: copy.capacityPartial(daily) };
      capacityRequest = 'request' in deferred ? deferred.request : undefined;
      if (deferred.error) annotate('log', failureDetail('capacity_dispatch', deferred.error));
      annotate('warning', deferred.message);
      await summary(deferred.message);
      for (const report of reports) if (report.outcome === waitingForCapacity) report.outcome = { ...report.outcome, capacityNotice: deferred.message };
    }
    const inputFailed = reports.some(r => r.outcome.kind === 'input');
    if (daily) {
      try {
        const previous = await findIssue(github);
        const body = renderIssue({ previousBody: previous?.body ?? null, branch: redact(branch), date: pacificDate(new Date(now()).toISOString()), agents: redactTree(reports), now: now(), oncePerPeriod });
        const clean = reports.every(r => r.outcome.kind === 'ok' || r.outcome.kind === 'empty');
        await publishIssue(github, { previous, body: body === null ? null : redact(body), clean, runsExhausted: refused?.runsExhausted ?? false, capacityWaiting: capacityWaiting && Boolean(waitingForCapacity), oncePerPeriod });
      } catch (error) {
        if (error.status === 403) { annotate('error', copy.issuePermission); return 1; }
        annotate('log', failureDetail('daily_issue', error));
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
      hasResults ? null : uncheckedNotice(redactTree(reports)),
      reports.filter(report => report.outcome.capacityNotice).map(report => copy.agentHeading(toInertText(redact(report.name)))));
    const newCount = reports.reduce((n, r) => n + (r.outcome.kind === 'ok' && r.outcome.result.comparison === 'compared' ? r.outcome.result.newFindings.length : 0), 0);
    const failOnNew = env.CF_ACTION_FAIL_ON_NEW === 'true' && newCount > 0;
    if (failOnNew) annotate('error', copy.failOnNew(newCount));
    return inputFailed || commentFailed || failOnNew ? 1 : 0;
  } catch (error) {
    if (error instanceof ConfigError) {
      if (error.cause instanceof Error) annotate('log', failureDetail('agent_files', error.cause));
      annotate('error', error.message);
      // A requested check runs outside the pull request's checks, so its reply is the only place the requester sees the problem.
      if (target.mode === 'pull_request') await comment(renderConfigErrorComment(error.message), null, false, configErrorNotice(error.message));
      return 1;
    }
    const stopped = await stopRetry(copy.capacityRetryUnexpected);
    annotate('log', failureDetail('run', error));
    annotate('warning', copy.unexpected(error.message)); return stopped;
  }
}
