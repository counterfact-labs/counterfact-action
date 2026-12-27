import { readFile as fsReadFile, appendFile as fsAppendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { copy, pacificDate, failureMessage } from './copy.mjs';
import { toInertText } from './inert.mjs';
import { loadConfig, assertFilesExist, ConfigError } from './config.mjs';
import { changedAgents } from './changes.mjs';
import { expandAgentFiles } from './expand.mjs';
import { writeProposal, cliArgs, runCli, classify, cliEnvironment, CLI_VERSION } from './cli.mjs';
import { withRetry, REPORTING_MARGIN_MS } from './retry.mjs';
import { dispatchCapacityRetry, capacityAttempt } from './dispatch.mjs';
import { validCapacityRequest, retryGitHub } from './request.mjs';
import { renderComment, plainNotChecked, uncheckedNotice, renderForkComment, renderNotChangedComment, renderNotConnectedComment, renderConfigErrorComment, configErrorNotice } from './render.mjs';
import { upsertComment, stopCapacityComment, findOwnComment, readCapacityRequest } from './comment.mjs';
import { refusalMarker } from './refusal.mjs';
import { findIssue, publishIssue, publishConnectIssue, renderIssue, resultsRecoveryNotice, retainedIncompleteSections } from './issue.mjs';
import { resolveCredential, OidcPermissionError } from './oidc.mjs';
import { annotate as productionAnnotate, failureDetail } from './annotate.mjs';
import { createRedactor, reportTokens } from './redact.mjs';
import { createResultStore } from './results.mjs';
import { isAnalysisComplete, analysisIncompleteMessage } from './analysis.mjs';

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
  const failurePosts = env.CF_ACTION_FAILURE_POSTS !== 'false' && (oncePerPeriod || capacityWaiting);
  const configChanges = env.CF_ACTION_CONFIG_CHANGES !== 'false';
  const partialResults = env.CF_ACTION_PARTIAL_RESULTS !== 'false' && failurePosts;
  const deadline = now() + 25 * 60_000;
  const analysisDeadline = deadline - (capacityWaiting ? REPORTING_MARGIN_MS : 0);
  let capacityRequest, retryRequest, stoppedMessage;
  const tokens = reportTokens(env);
  const mask = deps.mask ?? (value => process.stdout.write(`::add-mask::${value}\n`));
  const summary = async text => { if (env.GITHUB_STEP_SUMMARY) try { await (deps.appendFile ?? fsAppendFile)(env.GITHUB_STEP_SUMMARY, `${redact(text)}\n`); } catch { /* eslint-disable-line no-restricted-syntax -- A summary is a convenience; its loss must not hide the annotation. */ } };
  const redact = createRedactor(tokens);
  const redactTree = value => typeof value === 'string' ? redact(value) : Array.isArray(value) ? value.map(redactTree) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redactTree(entry)])) : value;
  const annotate = (kind, text) => (deps.annotate ?? productionAnnotate)(kind, redact(text));
  const reports = [];
  const unrecovered = [];
  const daily = target.mode === 'daily';
  let branch = target.branch;
  const resultStore = env.CF_ACTION_RESULTS_CACHE === 'false' ? null : deps.resultStore ?? (daily && tempDir ? createResultStore({ tempDir }) : null);
  async function comment(body, refusal = null, hasResults = false, unchecked = null, preserveAgents = []) {
    try {
      await retryGitHub(async () => {
        if (retryRequest) {
          const previous = await findOwnComment(github, target.number);
          const request = readCapacityRequest(previous?.body);
          if (request && request !== retryRequest) return;
        }
        await upsertComment(github, { number: target.number, body: redact(body), refusal, hasResults, oncePerPeriod, preserveAgents, capacityRequest, unchecked: unchecked === null ? null : redact(unchecked) });
      }, sleep);
      return 0;
    }
    catch (error) {
      if (error.status === 403) { annotate('error', copy.commentPermission); await summary(copy.commentPermission); return 1; }
      annotate('log', failureDetail('comment', error));
      annotate('warning', copy.commentFailed(error.message)); await summary(copy.commentFailed(error.message)); return 0;
    }
  }
  async function dailyPublish(failure = null, includeSummary = false) {
    let recoveryWarned = false;
    let retainedIncomplete = [];
    const options = { branch: redact(branch), date: pacificDate(new Date(now()).toISOString()), agents: redactTree(reports), now: now(), oncePerPeriod, failurePosts };
    let summaryBody = includeSummary ? renderIssue({ ...options, previousBody: null, retainSuperseded: false }) : null;
    try {
      await retryGitHub(async () => {
        const previous = await findIssue(github);
        const recovery = !recoveryWarned && resultsRecoveryNotice(previous, redactTree(unrecovered));
        if (recovery) {
          recoveryWarned = true;
          annotate(recovery.kind, recovery.message);
          if (recovery.kind === 'warning') await summary(recovery.message);
        }
        const body = renderIssue({ ...options, previousBody: previous?.body ?? null, failure });
        retainedIncomplete = env.CF_ANALYSIS_COMPLETENESS === '0' ? [] : retainedIncompleteSections(body ?? previous?.body, reports);
        if (retainedIncomplete.length && includeSummary) summaryBody = renderIssue({ ...options, previousBody: null, retainSuperseded: false, retainedSections: retainedIncomplete });
        const incomplete = retainedIncomplete.length > 0 || reports.some(r => !isAnalysisComplete(r.outcome));
        const clean = !failure && !incomplete && reports.every(r => r.outcome.kind === 'ok' || r.outcome.kind === 'empty');
        await publishIssue(github, { previous, body: body === null ? null : redact(body), clean, failed: incomplete || (failurePosts && (Boolean(failure) || reports.some(r => r.outcome.kind === 'input' || (r.outcome.kind === 'service' && !r.outcome.capacityNotice)))),
          runsExhausted: reports.some(r => r.outcome.runsExhausted), capacityWaiting: reports.some(r => r.outcome.capacityNotice), oncePerPeriod });
      }, sleep);
      if (summaryBody) await summary(summaryBody);
      return retainedIncomplete.length ? 1 : 0;
    } catch (error) {
      if (summaryBody) await summary(summaryBody);
      const message = error.status === 403 ? copy.issuePermission : copy.issueFailed(branch, error.message);
      annotate('log', failureDetail('daily_issue', error));
      annotate(error.status === 403 ? 'error' : 'warning', message);
      await summary(message);
      return retainedIncomplete.length || error.status === 403 ? 1 : 0;
    } finally {
      for (const { name, section } of retainedIncomplete) {
        annotate('error', failureMessage(`${name}: ${copy.analysisIncomplete}`));
        if (!summaryBody) await summary(section);
      }
    }
  }
  async function failureOutput(message, retryMessage = null, { config = false, prefix = copy.actionStopped } = {}) {
    const text = [config ? copy.configStopped : prefix, failureMessage(redact(message), toInertText), retryRequest ? stoppedMessage ?? retryMessage : null].filter(Boolean).join('\n\n');
    await summary(text);
    if (!failurePosts) return config && !daily ? comment(renderConfigErrorComment(redact(message)), null, false, configErrorNotice(redact(message))) : 0;
    if (daily) return dailyPublish(text);
    if (!retryRequest && env.GITHUB_RUN_ID) {
      try {
        const previous = await findOwnComment(github, target.number);
        const runId = readCapacityRequest(previous?.body)?.split(':')[0];
        if (runId && BigInt(runId) >= BigInt(env.GITHUB_RUN_ID)) return 0;
      } catch (error) { annotate('log', failureDetail('failure_comment', error)); }
    }
    return comment([copy.marker, copy.title, text].join('\n\n'), null, false, text + '\n\n' + copy.lastCheckNote.trim());
  }
  async function stopRetry(message, supersedingRunId = undefined) {
    if (!retryRequest && !supersedingRunId) return 0;
    try { if (await stopCapacityComment(github, { number: target.number, request: retryRequest, message, supersedingRunId })) stoppedMessage = message; return 0; }
    catch (error) {
      if (error.status === 403) { annotate('error', copy.commentPermission); await summary(copy.commentPermission); return 1; }
      annotate('log', failureDetail('capacity_comment', error));
      annotate('warning', copy.commentFailed(error.message)); return 0;
    }
  }
  try {
    if (target.mode === 'invalid') { annotate('error', target.error); await summary(target.error); return 1; }
    if (target.mode === 'pull_request' && target.skip === 'fork') { annotate('notice', copy.fork); return await comment(renderForkComment()); }
    const payload = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
    branch = daily ? target.branch : payload.repository.default_branch;
    if (target.mode === 'pull_request' && env.GITHUB_EVENT_NAME === 'workflow_dispatch' && capacityAttempt(payload.inputs) > 0 && validCapacityRequest(payload.inputs?.['capacity-request'])) retryRequest = payload.inputs['capacity-request'];
    if (target.mode === 'pull_request' && !retryRequest && await stopRetry(copy.capacityRetrySuperseded, env.GITHUB_RUN_ID)) return 1;
    const { agents } = await loadConfig(env.GITHUB_WORKSPACE, readFile, env);
    let selected = agents;
    if (!daily) {
      const paths = await github.listPullFiles(target.number);
      try {
        let configs = {};
        if (configChanges && paths.includes('counterfact.yml')) {
          const baseSha = (await github.getPull(target.number)).baseSha;
          if (!baseSha) throw new TypeError(copy.configMissing);
          const { mergeBaseSha } = await github.compareFiles(baseSha, target.headSha);
          if (!mergeBaseSha) throw new TypeError(copy.configMissing);
          configs = { baseConfig: await github.getFileContent('counterfact.yml', mergeBaseSha), headConfig: await readFile(`${env.GITHUB_WORKSPACE}/counterfact.yml`, 'utf8') };
        }
        selected = changedAgents(agents, paths, { ...configs, configChanges });
      } catch (error) {
        annotate('log', failureDetail('configuration_comparison', error));
        // If the base config is unavailable, validate and check every current entry.
        selected = changedAgents(agents, paths, { configChanges });
      }
    }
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
      if (error instanceof OidcPermissionError) { annotate('error', copy.idTokenPermission); await failureOutput(copy.idTokenPermission, copy.capacityRetrySignInFailed, { prefix: null }); return 1; }
      annotate('log', failureDetail('sign_in', error));
      annotate('warning', copy.signInUnavailable(error.message)); return await failureOutput(copy.signInUnavailable(error.message), copy.capacityRetrySignInFailed, { prefix: null }) || stopped;
    }
    if (credential.kind === 'service') { waitingForCapacity = credential; credential = { status: 'waiting', source: 'none' }; }
    if (credential.status === 'not_connected') {
      const url = credential.connectUrl;
      annotate('notice', copy.notConnectedNotice(url));
      await summary(copy.notConnected(url));
      if (!daily) return await comment(renderNotConnectedComment(url));
      try { await retryGitHub(() => publishConnectIssue(github, url, oncePerPeriod), sleep); }
      catch (error) {
        if (error.status === 403) { annotate('error', copy.issuePermission); await summary(copy.issuePermission); return 1; }
        annotate('log', failureDetail('connect_issue', error));
        annotate('warning', copy.issueFailed(target.branch, error.message)); await summary(copy.issueFailed(target.branch, error.message));
      }
      return 0;
    }
    if (credential.source === 'oidc') { mask(credential.token); tokens.push(credential.token); }
    const mode = daily ? { recordBaseline: branch } : { baseline: branch };
    const childEnv = cliEnvironment(credential.source === 'oidc' ? { ...env, CF_ACTION_TOKEN: credential.token } : env);
    if (hasFiles && !waitingForCapacity && cli.resolve) {
      const installation = await resolveCli({ ...cli, tempDir, sleep }, childEnv, capacityWaiting ? deadline : Infinity, now);
      if (installation === 'budget') waitingForCapacity = lastSignInCapacity;
      if (installation === 'failed') { await stopRetry(copy.capacityRetryCliUnavailable); annotate('error', copy.cliUnavailable(CLI_VERSION)); await failureOutput(copy.cliUnavailable(CLI_VERSION), copy.capacityRetryCliUnavailable, { prefix: null }); return 1; }
    }
    let refused, refusedAt = null;
    for (const [index, agent] of selected.entries()) {
      const timeLimit = { kind: 'service', cause: 'budget', message: copy.runTimeLimit(agent.name), retryable: false, budgetExhausted: true };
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
          const classified = classify(raw, { capacityWaiting, redact });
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
      if (outcome.kind === 'empty' || (outcome.kind === 'ok' && isAnalysisComplete(outcome.result) && outcome.result.analyzedFiles?.length === 0)) annotate('notice', copy.agentNoFiles(agent.name));
      else if (daily && outcome.kind === 'ok') {
        const notice = { recorded: copy.baselineRecorded, superseded: copy.baselineSuperseded, unchanged: (_branch, name) => copy.baselineUnchanged(name) }[outcome.result.comparison];
        if (notice) annotate('notice', notice(branch, agent.name));
      }
      let report = { name: agent.name, outcome, startedAt, sha: daily ? target.sha : target.headSha, staleBaseline: null };
      if (daily && outcome.kind === 'ok' && resultStore) {
        try {
          if (outcome.result.comparison === 'recorded') await resultStore.save(redactTree(report), branch);
          if (outcome.result.comparison === 'unchanged') {
            const baseline = outcome.result.baseline;
            const saved = await resultStore.load(baseline?.checkId);
            if (saved && saved.name === agent.name && saved.branch === branch && saved.sha === baseline.commit) report = saved;
            else unrecovered.push({ name: agent.name, commit: baseline?.commit });
          }
        } catch (error) {
          annotate('log', failureDetail('saved_results', error));
          if (outcome.result.comparison === 'unchanged') unrecovered.push({ name: agent.name, commit: outcome.result.baseline?.commit });
          else { annotate('warning', copy.resultsSaveFailed); await summary(copy.resultsSaveFailed); }
        }
      }
      // A cached report may predate disabling completeness in the workflow.
      if (report.outcome.kind === 'ok' && env.CF_ANALYSIS_COMPLETENESS === '0') {
        report = { ...report, outcome: { ...report.outcome, result: { ...report.outcome.result } } };
        for (const field of ['analysisComplete', 'warnings', 'limitReached']) delete report.outcome.result[field];
      }
      if (report.outcome.kind === 'ok' && !isAnalysisComplete(report.outcome.result)) annotate('error', failureMessage(`${agent.name}: ${analysisIncompleteMessage(report.outcome.result)}`));
      reports.push(report);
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
    const incomplete = reports.some(r => !isAnalysisComplete(r.outcome));
    if (daily) {
      const publicationFailed = await dailyPublish(null, true);
      return inputFailed || incomplete || publicationFailed ? 1 : 0;
    }
    let mainHead;
    for (const report of reports) {
      if (report.outcome.kind !== 'ok' || report.outcome.result.comparison !== 'compared' || !report.outcome.result.baseline?.commit) continue;
      if (now() >= deadline) break;
      try {
        const commit = report.outcome.result.baseline.commit;
        mainHead ??= await github.branchHeadSha(branch);
        if (commit !== mainHead) {
          const comparison = await github.compareFiles(commit, mainHead);
          const agent = selected.find(a => a.name === report.name);
          let configs = {};
          if (comparison.complete && configChanges && comparison.files.includes('counterfact.yml')) {
            configs = { baseConfig: await github.getFileContent('counterfact.yml', commit), headConfig: await github.getFileContent('counterfact.yml', mainHead) };
          }
          if (!comparison.complete || changedAgents([agent], comparison.files, { ...configs, configChanges }).length) report.staleBaseline = { commit };
        }
      } catch (error) {
        report.comparisonUnavailable = true;
        annotate('log', failureDetail('comparison', error));
        annotate('warning', copy.comparisonUnavailable);
      }
    }
    const hasResults = reports.some(report => report.outcome.kind === 'ok' || report.outcome.kind === 'empty');
    const newCount = reports.reduce((n, r) => n + (r.outcome.kind === 'ok' && r.outcome.result.comparison === 'compared' ? r.outcome.result.newFindings.length : 0), 0);
    const failOnNew = env.CF_ACTION_FAIL_ON_NEW === 'true' && newCount > 0;
    // Add stored period markers before shortening the reply, so omissions are counted once.
    const commentOptions = { shortSha: target.headSha.slice(0, 7), branch: redact(branch), agents: redactTree(reports), oncePerPeriod, failurePosts, hasResults, limit: Infinity };
    const body = renderComment(commentOptions) + (failOnNew ? '\n\n' + copy.failOnNew(newCount) : '');
    await summary(body);
    const commentFailed = await comment(body, oncePerPeriod && refused ? refusalMarker(refused, null, now()) : null, hasResults,
      hasResults ? null : uncheckedNotice(redactTree(reports), failurePosts),
      reports.filter(report => report.outcome.capacityNotice || (partialResults && hasResults && !['ok', 'empty'].includes(report.outcome.kind))).map(report => copy.agentHeading(toInertText(redact(report.name)))));
    if (failOnNew) annotate('error', copy.failOnNew(newCount));
    return inputFailed || incomplete || commentFailed || failOnNew ? 1 : 0;
  } catch (error) {
    if (error instanceof ConfigError) {
      if (error.cause instanceof Error) annotate('log', failureDetail('agent_files', error.cause));
      annotate('error', error.message);
      // A requested check runs outside the pull request's checks, so its reply is the only place the requester sees the problem.
      await failureOutput(error.message, null, { config: true });
      return 1;
    }
    const stopped = await stopRetry(copy.capacityRetryUnexpected);
    annotate('log', failureDetail('run', error));
    annotate('warning', copy.unexpected(error.message));
    return await failureOutput(error.message, copy.capacityRetryUnexpected) || stopped;
  }
}
