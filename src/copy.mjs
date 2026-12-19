export const countForm = (n, one, many) => n === 1 ? one : many;
export const pacificDate = iso => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', year: 'numeric',
}).format(new Date(iso));
export const pacificResetTime = iso => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(iso));

export const copy = Object.freeze({
  // Proposed: diagnostic for an invalid Action mode.
  modeInvalid: 'The mode input must be check or gate.',
  // Proposed: bounded run diagnostic, reserving time to report before job timeout.
  runTimeLimit: "Counterfact reached this check's time limit.",
  // Proposed: diagnostic when a bounded GitHub lookup cannot establish uniqueness.
  githubPagesIncomplete: 'GitHub returned more pages than Counterfact can read in one run.',
  // Proposed: diagnostic for a rejected pagination link.
  githubPaginationInvalid: 'GitHub returned a pagination link outside this repository.',

  // Proposed (Spec sentences retain their approved wording).
  agentHeading: (agentName) => `### ${agentName}`,
  // Proposed (Spec sentences retain their approved wording).
  explanationSummary: "<details><summary>Explanation</summary>",
  // Proposed (Spec sentences retain their approved wording).
  findingsHeading: "**Findings**",
  // Proposed (Spec sentences retain their approved wording).
  runsExhausted: "the workspace has used all its Counterfact runs for this period.",
  // Proposed (Spec sentences retain their approved wording).
  dailyRunLimit: "the workspace has used today's Counterfact run.",
  // Proposed (Spec sentences retain their approved wording).
  legacyDailyLimit: "the account's daily Counterfact limit was reached.",
  // Proposed (Spec sentences retain their approved wording).
  runsResume: (resetTime) => ` Runs are available again on ${resetTime} Pacific.`,
  // Proposed (Spec sentences retain their approved wording).
  planLink: (planUrl) => ` The workspace owner can [compare plans](${planUrl}).`,
  // Proposed (Spec sentences retain their approved wording).
  marker: "<!-- counterfact-action -->",
  // Proposed (Spec sentences retain their approved wording).
  title: "## Counterfact",
  // Proposed (Spec sentences retain their approved wording).
  newHeading: "**New in this pull request**",
  // Proposed (Spec sentences retain their approved wording).
  fixedHeading: "**Fixed by this pull request**",
  // Proposed (Spec sentences retain their approved wording).
  noNew: "No new problems found in the agent's files.",
  // Proposed (Spec sentences retain their approved wording).
  unavailable: "Counterfact was unavailable; this pull request was not checked.",
  // Proposed (Spec sentences retain their approved wording).
  prNotChecked: "This pull request was not checked: ",
  // Proposed (Spec sentences retain their approved wording).
  fork: "Counterfact does not check pull requests from forks yet.",
  // Proposed (Spec sentences retain their approved wording).
  issueTitle: "Counterfact: agent check",
  // Proposed (Spec sentences retain their approved wording).
  issueMarker: "<!-- counterfact-action:issue -->",
  // Proposed (Spec sentences retain their approved wording).
  noFindings: "No problems found in the agent's files.",
  // Proposed (Spec sentences retain their approved wording).
  dailyUnavailable: (date) => `The daily check on ${date} could not run because Counterfact was unavailable.`,
  // Proposed (Spec sentences retain their approved wording).
  dailyNotChecked: (date) => `The daily check on ${date} did not run: `,
  // Proposed (Spec sentences retain their approved wording).
  lastCheckNote: " The findings below are from the last check that ran.",
  // Proposed (Spec sentences retain their approved wording).
  configMissing: "counterfact.yml was not found at the repository root. Add it with each agent's name and files, as shown in the Counterfact Action's README.",
  // Proposed (Spec sentences retain their approved wording).
  configSyntax: (parserMessage) => `counterfact.yml could not be read as YAML: ${parserMessage} Fix the syntax, then run the check again.`,
  // Proposed (Spec sentences retain their approved wording).
  configVersion: "counterfact.yml must contain version: 1.",
  // Proposed (Spec sentences retain their approved wording).
  configAgents: "counterfact.yml needs an agents list with at least one agent.",
  // Proposed (Spec sentences retain their approved wording).
  configUnknownKey: (key, where) => `counterfact.yml has an unknown key "${key}" in ${where}. Remove it or correct its spelling.`,
  // Proposed (Spec sentences retain their approved wording).
  configName: "Each agent in counterfact.yml needs a name of 1 to 200 characters on one line.",
  // Proposed (Spec sentences retain their approved wording).
  configDuplicateName: (name) => `Two agents in counterfact.yml are named "${name}". Give each agent a different name.`,
  // Proposed (Spec sentences retain their approved wording).
  configFileCount: (name, n) => `Agent "${name}" in counterfact.yml lists ${n} files. An agent can list 1 to 5 files.`,
  // Proposed (Spec sentences retain their approved wording).
  configRole: (path, name, role) => `File ${path} of agent "${name}" has the role "${role}". Use prompt, tools, model-calling code, config, or other.`,
  // Proposed (Spec sentences retain their approved wording).
  configPath: (path, name) => `File path "${path}" of agent "${name}" must be relative to the repository root and must not contain .. segments.`,
  // Proposed (Spec sentences retain their approved wording).
  configDuplicatePath: (name, path) => `Agent "${name}" lists ${path} more than once.`,
  // Proposed (Spec sentences retain their approved wording).
  configFileMissing: (name, path) => `Agent "${name}" lists ${path}, but that file does not exist in this commit. Update counterfact.yml to match the agent's files.`,
  // Proposed (Spec sentences retain their approved wording).
  tokenEmpty: "The token input is empty. Create a CI token in the Counterfact console and save it as the repository secret COUNTERFACT_TOKEN.",
  // Proposed (Spec sentences retain their approved wording).
  prNumberInvalid: "The pull-request input must be a pull request number, such as 42.",
  // Proposed (Spec sentences retain their approved wording).
  cliInputError: (agentName, cliMessage) => `Counterfact could not check ${agentName}: ${cliMessage}`,
  // Proposed (Spec sentences retain their approved wording).
  commentPermission: "Counterfact could not post its comment because the workflow's token lacks permission. Add pull-requests: write under permissions in the workflow file.",
  // Proposed (Spec sentences retain their approved wording).
  issuePermission: "Counterfact could not update its issue because the workflow's token lacks permission. Add issues: write under permissions in the workflow file.",
  // Proposed (Spec sentences retain their approved wording).
  unavailableWarning: (agentName, cliMessage) => `Counterfact was unavailable, so ${agentName} was not checked: ${cliMessage}`,
  // Proposed (Spec sentences retain their approved wording).
  outOfRunsWarning: (agentName, cliMessage) => `Counterfact did not check ${agentName}: ${cliMessage}`,
  // Proposed (Spec sentences retain their approved wording).
  unexpected: (message) => `The Counterfact Action stopped unexpectedly, so this run was not checked: ${message}`,
  // Proposed (Spec sentences retain their approved wording).
  commentFailed: (message) => `Counterfact checked this pull request but could not post its comment: ${message}`,
  // Proposed (Spec sentences retain their approved wording).
  issueFailed: (branch, message) => `Counterfact checked ${branch} but could not update its issue: ${message}`,
  // Proposed (Spec sentences retain their approved wording).
  noAgentFiles: "No agent files changed",
  // Proposed (Spec sentences retain their approved wording).
  unsupportedEvent: (eventName) => `Counterfact runs once a day, on /counterfact comments, and on manual runs, so this ${eventName} run was skipped.`,
  // Proposed (Spec sentences retain their approved wording).
  notPullRequest: "/counterfact works only in pull request comments.",
  // Proposed (Spec sentences retain their approved wording).
  notWriter: (login) => `${login} does not have write access to this repository, so the /counterfact request was ignored.`,
  // Proposed (Spec sentences retain their approved wording).
  prClosed: (n) => `Pull request ${n} is closed, so it was not checked.`,
  // Proposed (Spec sentences retain their approved wording).
  baselineRecorded: (branch, agentName) => `Recorded the ${branch} baseline for ${agentName}.`,
  // Proposed (Spec sentences retain their approved wording).
  baselineSuperseded: (branch, agentName) => `A later check already recorded the ${branch} baseline for ${agentName}, so this result was saved without replacing it.`,
  // Proposed (Spec sentences retain their approved wording).
  baselineUnchanged: (agentName) => `${agentName} has not changed since its last recorded check, so no run was spent.`,
  // Proposed (Spec sentences retain their approved wording).
  unreadableOutput: "Counterfact's output could not be read.",
  // Proposed (Spec sentences retain their approved wording).
  timedOut: "Counterfact did not finish within 15 minutes.",
  // Proposed (Spec sentences retain their approved wording).
  checkedCommit: (shortSha) => `Checked commit \`${shortSha}\`.`,
  // Proposed (Spec sentences retain their approved wording).
  noBaseline: (branch) => `\`${branch}\` has no recorded Counterfact check for this agent yet, so this list shows every finding in this pull request's version of the agent's files.`,
  // Proposed (Spec sentences retain their approved wording).
  staleBaseline: (branch, shortSha) => `This comparison uses the findings recorded for \`${branch}\` at commit \`${shortSha}\`. The agent's files on \`${branch}\` changed after that commit, so some findings listed as new or fixed may come from those later changes.`,
  // Proposed (Spec sentences retain their approved wording).
  notChanged: (shortSha) => `This pull request does not change the agent files listed in counterfact.yml, so commit \`${shortSha}\` was not checked.`,
  // Proposed (Spec sentences retain their approved wording).
  issueIntro: (branch) => `Counterfact checks \`${branch}\` once a day when an agent's files have changed. This issue lists the latest findings for each agent in counterfact.yml.`,
  // Proposed (Spec sentences retain their approved wording).
  agentCheckedAt: (shortSha, date) => `Checked at commit \`${shortSha}\` on ${date}.`,
  // Proposed (Spec sentences retain their approved wording).
  unchangedNoSection: (shortSha, date) => `The agent's files have not changed since the check recorded at commit \`${shortSha}\` on ${date}. That check's findings are not listed here because this issue was created after it.`,
  // Proposed (Spec sentences retain their approved wording).
  sectionStart: (encodedName) => `<!-- counterfact-agent:${encodedName} -->`,
  // Proposed (Spec sentences retain their approved wording).
  sectionEnd: "<!-- /counterfact-agent -->",
  // Proposed
  findingLine: (title, file = null, line = null) => `- ${title}${file ? ` (\`${file}\`${line != null ? `, line ${line}` : ''})` : ''}`,
  // Proposed
  omittedExplanations: n => `${n} more ${countForm(n, 'explanation was', 'explanations were')} left out because this text reached GitHub's size limit.`,
  // Proposed
  failOnNew: n => `This pull request adds ${n} new Counterfact ${countForm(n, 'finding', 'findings')}, and fail-on-new is true.`,
  notCheckedReason: code => code === 'daily_run_limit' ? copy.dailyRunLimit : code === 'beta_daily_limit' ? copy.legacyDailyLimit : copy.runsExhausted,
});
