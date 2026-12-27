import { MAX_CAPACITY_DISPATCHES } from './retry.mjs';
export const countForm = (n, one, many) => n === 1 ? one : many;
export const pacificDate = iso => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', year: 'numeric',
}).format(new Date(iso));
export const pacificResetTime = iso => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(iso));

// Approved by the owner, December 26, 2026: launch-day support for failed checks.
const DISCUSSIONS_HELP = 'Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions';
// Format untrusted text separately so the approved support URL stays intact.
export function failureMessage(message, format = text => text) {
  const suffix = ` ${DISCUSSIONS_HELP}`;
  return format(message.endsWith(suffix) ? message.slice(0, -suffix.length) : message) + suffix;
}

export const copy = Object.freeze({
  // Proposed. Arya approval pending.
  actionStopped: 'This check stopped because the Action encountered an error.',
  configStopped: 'This check did not run because counterfact.yml needs a correction.',
  agentAllowance: 'This agent was not checked because no runs were available. Read the allowance notice in this comment, then request another check when runs are available.',
  failureCause: (name, cause) => ({
    input: `The check for ${name} did not run because the CLI reported an error.`,
    service: `The check for ${name} could not finish because the CLI reported a service error.`,
    timeout: `The check for ${name} stopped because the analysis exceeded its 15-minute time limit.`,
    budget: `The check for ${name} stopped because the Action reached its 25-minute time limit.`,
    spawn: `The check for ${name} did not run because the CLI could not start.`,
    unreadable: `The result of the check for ${name} could not be read.`,
  })[cause] ?? `The result of the check for ${name} could not be read.`,
  runningCommentFailed: message => `Counterfact could not post its running comment: ${message}. The check is continuing. Results will be in the job summary if the final comment cannot be posted.`,
  runningStopped: 'This requested check stopped before posting its results. Follow the workflow run for the outcome, then comment /counterfact to request another check.',
  runningCleanupFailed: 'Counterfact could not verify its running comment. Follow the workflow run for the outcome.',
  comparisonUnavailable: 'The comparison with the default branch could not be made, so these findings use the recorded baseline and its freshness could not be verified.',
  checkRunning: (sha, url) => `The check for commit \`${sha}\` is running. This comment will show the results when it finishes. Follow the [workflow run](${url}) for progress.`,
  setupValid: 'Counterfact setup looks right. The first check with this configuration runs after merge. If it does not start by itself, run `gh workflow run counterfact.yml`.',
  setupInvalid: 'Counterfact setup needs a correction. Fix the problem in counterfact.yml, then reopen this pull request to validate setup again.',
  setupCommentFailed: 'Counterfact could not post its setup validation comment. Read the validation outcome in the job summary, then run this workflow again to post it.',
  setupUnavailable: 'Counterfact could not validate setup because GitHub could not provide the files needed for validation. Run this workflow again to validate setup.',
  setupDirectoryLimit: path => `GitHub's listing for folder "${path}" reached its 1,000-entry limit. List individual files or smaller folders in counterfact.yml, then reopen this pull request to validate setup again.`,
  setupReportAccepted: 'Counterfact setup pull request report was sent and accepted.',
  setupReportSkipped: reason => `Counterfact setup pull request report was not sent because ${reason}.`,
  setupReportRejected: reason => `Counterfact setup pull request report was not accepted because ${reason}.`,
  setupReportFilesUnavailable: 'the setup pull request files could not be read',
  setupReportDisabled: 'setup reporting is disabled',
  setupReportPermission: 'id-token: write permission is missing',
  setupReportHttp: status => `the service returned HTTP ${status}`,
  setupReportTimeout: 'the request timed out',
  setupReportRequestFailed: 'the report request failed',
  setupReportIdentityFailed: 'the identity token request failed',
  setupReportIdentityTimeout: 'the identity token request timed out',
  resultsSaveFailed: 'Counterfact could not retain these results for publication recovery. The findings are in this job summary.',
  resultsRestoreFailed: "Counterfact could not recover the recorded findings. Any findings already in the issue are kept. Findings return after the agent's files change and Counterfact checks the agent again.",
  resultsRestoreQuiet: 'Counterfact could not recover the recorded results. The issue is absent or closed.',
  // Owner-supplied verbatim in the original Action brief, December 26, 2026 (these three messages only).
  capacityWaiting: seconds => `Counterfact is at capacity, so this check is waiting and will start automatically. Next try in ${seconds} seconds.`,
  capacityRedispatched: minutes => `Counterfact is still at capacity. A new run of this check will start automatically in ${minutes} minutes.`,
  capacityDispatchDenied: "Counterfact is still at capacity. This check will run again automatically with the next daily check. To have it retry sooner, add `actions: write` to the workflow's permissions.",
  // Proposed: daily retry limits, dispatch failures and input validation. Arya approval pending.
  capacityChainLimit: `Counterfact is still at capacity. This check has reached its limit of ${MAX_CAPACITY_DISPATCHES} automatic retries. The next daily check will try again automatically.`,
  capacityDispatchUnavailable: 'Counterfact is still at capacity. GitHub could not start another run. The next daily check will try again automatically.',
  capacityDispatchInputs: 'Counterfact is still at capacity. The next daily check will try again automatically. Add the capacity retry inputs from the Counterfact Action README to this workflow to enable earlier retries.',
  capacityInputsInvalid: `The capacity retry inputs are invalid. Use a not-before timestamp less than 6 hours ahead and a capacity-attempt count from 1 to ${MAX_CAPACITY_DISPATCHES}, or leave both empty.`,
  // Proposed: PRs have no automatic daily check. Arya approval pending.
  capacityPrDispatchDenied: "Counterfact is still at capacity. To retry this pull request check, add `actions: write` to the workflow's permissions and comment `/counterfact` again.",
  capacityPrChainLimit: `Counterfact is still at capacity. This check has reached its limit of ${MAX_CAPACITY_DISPATCHES} automatic retries. To retry this pull request check, comment \`/counterfact\` again.`,
  capacityPrDispatchUnavailable: 'Counterfact is still at capacity. GitHub could not start another run. To retry this pull request check, comment `/counterfact` again.',
  capacityPrDispatchInputs: 'Counterfact is still at capacity. Add the capacity retry inputs from the Counterfact Action README to this workflow, then comment `/counterfact` again.',
  // Proposed: avoid paying again for agents already analyzed. Arya approval pending.
  capacityPartial: daily => 'Counterfact is still at capacity. Automatic retries have stopped to avoid repeating an analysis. ' + (daily ? 'The next daily check will try again automatically.' : 'To retry this pull request check, comment `/counterfact` again.'),
  // Approved December 27, 2026: replace an earlier automatic-start promise when its retry stops.
  capacityRetryHeadChanged: 'This automatic retry stopped because the pull request changed commits. No further retry is scheduled for this request.',
  capacityRetryUnverified: "This automatic retry stopped because GitHub's workflow history could not be verified. No further retry is scheduled for this request.",
  capacityRetryPullUnavailable: 'This automatic retry stopped because GitHub could not load the pull request. No further retry is scheduled for this request.',
  capacityRetryDisabled: 'This automatic retry stopped because capacity waiting was disabled. No further retry is scheduled for this request.',
  capacityRetrySuperseded: 'A newer request replaced this automatic retry. No further retry is scheduled for this request.',
  capacityRetryRerun: 'This automatic retry stopped because the workflow was rerun manually. No further retry is scheduled for this request.',
  capacityRetrySignInFailed: 'This automatic retry stopped because Counterfact could not sign in. No further retry is scheduled for this request.',
  capacityRetryCliUnavailable: 'This automatic retry stopped because the Counterfact CLI could not be installed. No further retry is scheduled for this request.',
  capacityRetryUnexpected: 'This automatic retry stopped because the check encountered an unexpected error. No further retry is scheduled for this request.',
  capacityRetryInvalidInputs: 'This automatic retry stopped because its retry inputs were invalid. No further retry is scheduled for this request.',

  // Approved: diagnostic for an invalid Action mode.
  modeInvalid: 'The mode input must be check or gate.',
  // Approved: warning for the overall check deadline (batch 2, contradiction 2).
  runTimeLimit: agentName => failureMessage(`Counterfact reached this check's 25-minute time limit, so ${agentName} was not checked.`),
  // Approved: diagnostic when a bounded GitHub lookup cannot establish uniqueness.
  githubPagesIncomplete: 'GitHub returned more pages than the Counterfact Action can read in one check.',
  // Approved: diagnostic for a rejected pagination link.
  githubPaginationInvalid: 'GitHub returned a pagination link outside this repository.',

  // Approved (Spec sentences retain their approved wording).
  agentHeading: (agentName) => `### ${agentName}`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  explanationSummary: "<details><summary>Why</summary>",
  // Approved (Claude, under the December 18, 2026 wording delegation).
  filesAnalyzedSummary: n => `<details><summary>Files analyzed (${n})</summary>`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  notAnalyzedHeading: 'Not analyzed:',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  fileTooLarge: 'too large',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  fileSecret: 'contains a secret',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  fileNotPartOfAgent: 'not part of this agent',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  fileOverBudget: 'over the size budget',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  fileUnavailable: 'unavailable',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  noFilesToCheck: 'This agent has no files to check.',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  agentNoFiles: name => `${name} has no files to check.`,
  // Approved (Spec sentences retain their approved wording).
  findingsHeading: "**Findings**",
  // Approved (Spec sentences retain their approved wording).
  runsExhausted: "the account has used all its Counterfact runs for this period.",
  // Approved (Spec sentences retain their approved wording).
  dailyRunLimit: "the account has used today's Counterfact run.",
  // Approved (Spec sentences retain their approved wording).
  legacyDailyLimit: "the account's daily Counterfact limit was reached.",
  // Approved (Spec sentences retain their approved wording).
  runsResume: (resetTime) => ` Runs are available again on ${resetTime} Pacific.`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  planLink: (planUrl) => ` [Choose a plan](${planUrl}).`,
  // Approved 2026-12-25 (Claude, under the December 18, 2026 wording delegation): the plan link in a plain-text job annotation (CI-40).
  planLinkPlain: (planUrl) => `Choose a plan: ${planUrl}`,
  // Approved (Spec sentences retain their approved wording).
  marker: "<!-- counterfact-action -->",
  // Approved (Spec sentences retain their approved wording).
  title: "## Counterfact",
  // Approved (Spec sentences retain their approved wording).
  newHeading: "**New in this pull request**",
  // Approved (Spec sentences retain their approved wording).
  fixedHeading: "**Fixed by this pull request**",
  // Approved (Spec sentences retain their approved wording).
  noNew: "No new problems found in the agent's files.",
  // Approved Dec 27, 2026 (docs/action-strings.md, Analysis completeness).
  analysisIncomplete: 'Analysis incomplete.',
  // Approved Dec 27, 2026 (docs/action-strings.md, Analysis completeness).
  analysisSpendingLimit: 'Some checks were skipped to keep this analysis within its spending limit.',
  // Approved (Spec sentences retain their approved wording).
  unavailable: failureMessage("Counterfact was unavailable; this pull request was not checked."),
  // Approved (Spec sentences retain their approved wording).
  prNotChecked: "This pull request was not checked: ",
  // Approved (Spec sentences retain their approved wording).
  fork: "Counterfact does not check pull requests from forks yet.",
  // Approved (Spec sentences retain their approved wording).
  issueTitle: "Counterfact: agent check",
  // Approved (Spec sentences retain their approved wording).
  issueMarker: "<!-- counterfact-action:issue -->",
  // Approved (Spec sentences retain their approved wording).
  noFindings: "No problems found in the agent's files.",
  // Approved (Spec sentences retain their approved wording).
  dailyUnavailable: (date, suffix = '') => failureMessage(`The daily check on ${date} could not run because Counterfact was unavailable.${suffix}`),
  // Approved (Spec sentences retain their approved wording).
  dailyNotChecked: (date) => `The daily check on ${date} did not run: `,
  // Approved 2026-12-25 (Claude, under the December 18, 2026 wording delegation): allowance prefix with no time of day, since a run by hand also shows it (CI-39).
  tonightNotChecked: "The daily check didn't run: ",
  // The prefix that Action releases before December 25, 2026 wrote; an open issue may still carry it.
  legacyTonightNotChecked: "Tonight's check didn't run: ",
  // Approved 2026-12-21 (Claude, by principle): pull request allowance prefix.
  requestedNotChecked: "This check didn't run: ",
  // Approved (Spec sentences retain their approved wording).
  lastCheckNote: " The findings below are from the last check that ran.",
  // Approved (Spec sentences retain their approved wording).
  configMissing: "counterfact.yml was not found at the repository root. Add it with each agent's name and files, as shown in the Counterfact Action's README.",
  // Approved (Spec sentences retain their approved wording).
  configSyntax: (parserMessage) => `counterfact.yml could not be read as YAML: ${parserMessage} Fix the syntax, then run the check again.`,
  // Approved (Spec sentences retain their approved wording).
  configVersion: "counterfact.yml must contain version: 1.",
  // Approved (Spec sentences retain their approved wording).
  configAgents: "counterfact.yml needs an agents list with at least one agent.",
  // Approved (Spec sentences retain their approved wording).
  configUnknownKey: (key, where) => `counterfact.yml has an unknown key "${key}" in ${where}. Remove it or correct its spelling.`,
  // Approved (Spec sentences retain their approved wording).
  configName: "Each agent in counterfact.yml needs a name of 1 to 200 characters on one line.",
  // Approved (Spec sentences retain their approved wording).
  configDuplicateName: (name) => `Two agents in counterfact.yml are named "${name}". Give each agent a different name.`,
  // Approved (Spec sentences retain their approved wording).
  configLegacyFileCount: (name, n) => `Agent "${name}" in counterfact.yml lists ${n} files. An agent can list 1 to 5 files.`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  configFileCount: (name, n) => `Agent "${name}" in counterfact.yml lists ${n} files and folders. An agent can list 1 to 200 files and folders.`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  configExpandedFileCount: name => `Agent "${name}" in counterfact.yml expands to more than 200 files. List fewer files or a smaller folder.`,
  // Approved (Spec sentences retain their approved wording).
  configRole: (path, name, role) => `File ${path} of agent "${name}" has the role "${role}". Use prompt, tools, model-calling code, config, or other.`,
  // Approved (Spec sentences retain their approved wording).
  configPath: (path, name) => `File path "${path}" of agent "${name}" must be relative to the repository root and must not contain .. segments.`,
  // Approved December 19: a path the CLI would refuse for its length.
  configPathLength: (name) => `A file path of agent "${name}" in counterfact.yml is longer than 512 characters. Shorten the path or move the file.`,
  // Approved (Spec sentences retain their approved wording).
  configDuplicatePath: (name, path) => `Agent "${name}" lists ${path} more than once.`,
  // Approved (Spec sentences retain their approved wording).
  configFileMissing: (name, path) => `Agent "${name}" lists ${path}, but that file does not exist in this commit. Update counterfact.yml to match the agent's files.`,
  // Proposed: without a saved secret, sign-in uses the workflow's GitHub identity token.
  idTokenPermission: failureMessage("Counterfact could not sign in because the workflow cannot request a GitHub identity token. Add id-token: write under permissions in the workflow file."),
  // Proposed: the repository is not linked to an account yet (one sentence and the link).
  notConnected: (connectUrl) => `[Connect this repository to a Counterfact account](${connectUrl}) to start checks.`,
  // Proposed: the same sentence as an annotation, where Markdown links do not render.
  notConnectedNotice: (connectUrl) => `Connect this repository to a Counterfact account to start checks: ${connectUrl}`,
  // Proposed: the sign-in exchange failed for a reason other than permission.
  signInUnavailable: (message) => failureMessage(`Counterfact could not sign in, so nothing was checked: ${message}`),
  // Approved (Spec sentences retain their approved wording).
  prNumberInvalid: "The pull-request input must be a pull request number, such as 42.",
  // Approved (Spec sentences retain their approved wording).
  cliInputError: (agentName, cliMessage) => failureMessage(`Counterfact could not check ${agentName}: ${cliMessage}`),
  // Approved (Spec sentences retain their approved wording).
  commentPermission: failureMessage("Counterfact could not post its comment because the workflow's token lacks permission. Add pull-requests: write under permissions in the workflow file."),
  // Approved (Spec sentences retain their approved wording).
  issuePermission: failureMessage("Counterfact could not update its issue because the workflow's token lacks permission. Add issues: write under permissions in the workflow file."),
  // Approved (Spec sentences retain their approved wording).
  unavailableWarning: (agentName, cliMessage) => failureMessage(`Counterfact was unavailable, so ${agentName} was not checked: ${cliMessage}`),
  // Approved (Spec sentences retain their approved wording).
  outOfRunsWarning: (agentName, cliMessage) => `Counterfact did not check ${agentName}: ${cliMessage}`,
  // Approved December 19: error when npm cannot provide the pinned CLI.
  cliUnavailable: (version) => failureMessage(`The Counterfact CLI ${version} could not be installed from npm, so nothing was checked. Run the job again, and check that the runner can reach the npm registry.`),
  // Approved (Spec sentences retain their approved wording).
  unexpected: (message) => failureMessage(`The Counterfact Action stopped unexpectedly, so nothing was checked: ${message}`),
  // Proposed. Arya approval pending.
  commentFailed: (message) => failureMessage(`Counterfact could not post its comment: ${message}`),
  // Proposed. Arya approval pending.
  issueFailed: (branch, message) => failureMessage(`Counterfact could not update its issue for ${branch}: ${message}`),
  // Approved (Spec sentences retain their approved wording).
  noAgentFiles: "No agent files changed",
  // Approved (Spec sentences retain their approved wording).
  unsupportedEvent: (eventName) => `Counterfact checks once a day, on a /counterfact comment, or when the workflow is started by hand, so it ignored this ${eventName} event.`,
  // Approved (Spec sentences retain their approved wording).
  notPullRequest: "/counterfact works only in pull request comments.",
  // Approved (Spec sentences retain their approved wording).
  notWriter: (login) => `${login} does not have write access to this repository, so the /counterfact request was ignored.`,
  // Approved (Spec sentences retain their approved wording).
  prClosed: (n) => `Pull request ${n} is closed, so it was not checked.`,
  // Approved (Spec sentences retain their approved wording).
  baselineRecorded: (branch, agentName) => `Counterfact recorded a check of ${agentName} on ${branch}.`,
  // Approved (Spec sentences retain their approved wording).
  baselineSuperseded: (branch, agentName) => `A later check of ${agentName} on ${branch} was already recorded, so this check was saved without replacing it.`,
  // Approved (Spec sentences retain their approved wording).
  baselineUnchanged: (agentName) => `${agentName} has not changed since its last recorded check, so no run was used.`,
  // Approved 2026-12-23 (Claude, under the December 18, 2026 wording delegation): a finished analysis whose result fails validation.
  resultUnreadable: (agentName, field) => failureMessage(`Counterfact analyzed ${agentName}, but the Action could not read the result (${field}), so it is not reported here. The job log links to the full results.`),
  // Approved 2026-12-23 (Claude, under the December 18, 2026 wording delegation): the same case in a pull request reply.
  resultUnreadableComment: failureMessage("Counterfact analyzed this agent, but the Action could not read the result. The workflow run's log links to the full results."),
  // Approved (Spec sentences retain their approved wording).
  unreadableOutput: "Counterfact's output could not be read.",
  // Approved (Spec sentences retain their approved wording).
  timedOut: "Counterfact did not finish within 15 minutes.",
  // Approved (Spec sentences retain their approved wording).
  checkedCommit: (shortSha) => `Counterfact checked commit \`${shortSha}\`.`,
  // Approved 2026-12-25 (Claude, under the December 18, 2026 wording delegation): Arya's E2E-6 decision B, CLI analyses are not CI checks.
  noBaseline: (branch) => `\`${branch}\` has no recorded CI check for this agent yet, so this list shows every finding in this pull request's version of the agent's files. Comparisons with \`${branch}\` start after its first CI check, and a Counterfact CLI analysis of \`${branch}\` does not count as one.`,
  // Approved (Spec sentences retain their approved wording).
  staleBaseline: (branch, shortSha) => `This comparison uses the findings recorded for \`${branch}\` at commit \`${shortSha}\`. The agent's files on \`${branch}\` changed after that commit, so some findings listed as new or fixed may come from those later changes.`,
  // Approved (Spec sentences retain their approved wording).
  notChanged: (shortSha) => `This pull request does not change the agent files listed in counterfact.yml, so commit \`${shortSha}\` was not checked.`,
  // Approved (Spec sentences retain their approved wording).
  issueIntro: (branch) => `Counterfact checks \`${branch}\` once a day when an agent's files have changed. This issue lists the latest findings for each agent in counterfact.yml.`,
  // Approved (Spec sentences retain their approved wording).
  agentCheckedAt: (shortSha, date) => `Counterfact checked commit \`${shortSha}\` on ${date}.`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  unchangedNoSection: (shortSha, date) => `The agent's files have not changed since the check recorded at commit \`${shortSha}\` on ${date}. That check's findings are not listed in this issue. They appear here after the agent's files change and Counterfact checks the agent again.`,
  // Approved (Spec sentences retain their approved wording).
  sectionStart: (encodedName) => `<!-- counterfact-agent:${encodedName} -->`,
  // Approved (Spec sentences retain their approved wording).
  sectionEnd: "<!-- /counterfact-agent -->",
  // Approved (Claude, under the December 18, 2026 wording delegation).
  priorityHigh: 'High',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  priorityMedium: 'Medium',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  priorityLow: 'Low',
  // Approved (Claude, under the December 18, 2026 wording delegation).
  findingLine: (title, priority = null) => `${priority == null ? '' : `**${priority}** · `}${title}`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  findingLocation: (file, line = null) => `\`${file}\`${line != null ? `, line ${line}` : ''}`,
  // Approved (Claude, under the December 18, 2026 wording delegation).
  findingIfLeft: ifLeft => `If left: ${ifLeft}`,
  // Approved
  omittedExplanations: n => `${n} more ${countForm(n, 'explanation was', 'explanations were')} left out because this text reached GitHub's size limit.`,
  // Approved
  failOnNew: n => `This pull request adds ${n} new Counterfact ${countForm(n, 'finding', 'findings')}, and fail-on-new is true.`,
});
