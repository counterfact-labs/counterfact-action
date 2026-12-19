# Action wording for Arya’s approval

Status: pending approval. Source: December 18 Action plan.

Text marked **Spec** is quoted from an approved spec. Everything else is **Proposed**. `{…}` are placeholders; agent names, titles, and explanations are user or model content and are rendered through `toInertText` (Task 7). Dates and times are Pacific (`America/Los_Angeles`): `{date}` is like `December 18, 2026`, `{resetTime}` like `January 1 at 12:00 AM`. All entries live in `src/copy.mjs` under the IDs below.

Shared by the comment and the issue:

| ID | Text | Status |
|---|---|---|
| `agentHeading` | `### {agentName}` | Proposed |
| `findingLine` | ``- {title} (`{file}`, line {line})``; without a line ``- {title} (`{file}`)``; without a file `- {title}` | Proposed |
| `explanationSummary` | `<details><summary>Explanation</summary>` … `</details>` | Proposed |
| `findingsHeading` | `**Findings**` | Proposed |
| `omittedExplanations` | `{n} more explanation was left out because this text reached GitHub's size limit.` / `{n} more explanations were left out …` | Proposed |
| `runsExhausted` | `the workspace has used all its Counterfact runs for this period.` (same wording as the CLI's fallback string) | Proposed |
| `dailyRunLimit` | `the workspace has used today's Counterfact run.` (same wording as the CLI's fallback string) | Proposed |
| `legacyDailyLimit` | `the account's daily Counterfact limit was reached.` (for `beta_daily_limit`; from the spec 7 item 1 sentence) | Spec |
| `runsResume` | ` Runs are available again on {resetTime} Pacific.` (only when `resetsAt` is known) | Proposed |
| `planLink` | ` The workspace owner can [compare plans]({planUrl}).` (only when `planUrl` is an https URL; the only link anywhere) | Proposed |

Pull request comment:

| ID | Text | Status |
|---|---|---|
| `marker` | `<!-- counterfact-action -->` (hidden) | Proposed |
| `title` | `## Counterfact` | Proposed |
| `checkedCommit` | ``Checked commit `{shortSha}`.`` | Proposed |
| `newHeading` | `**New in this pull request**` | Spec |
| `fixedHeading` | `**Fixed by this pull request**` | Spec |
| `noNew` | `No new problems found in the agent's files.` | Spec |
| `noBaseline` | `` `{branch}` has no recorded Counterfact check for this agent yet, so this list shows every finding in this pull request's version of the agent's files. `` | Proposed |
| `staleBaseline` | ``This comparison uses the findings recorded for `{branch}` at commit `{shortSha}`. The agent's files on `{branch}` changed after that commit, so some findings listed as new or fixed may come from those later changes.`` | Proposed |
| `unavailable` | `Counterfact was unavailable; this pull request was not checked.` | Spec |
| `prNotChecked` | `This pull request was not checked: ` followed by `runsExhausted`, `dailyRunLimit`, or `legacyDailyLimit`, then `runsResume` and `planLink` when known | Proposed (replaces the spec 7 item 1 sentence, which named the beta daily limit) |
| `notChanged` | ``This pull request does not change the agent files listed in counterfact.yml, so commit `{shortSha}` was not checked.`` | Proposed |
| `fork` | `Counterfact does not check pull requests from forks yet.` (comment and notice) | Proposed (spec: "a notice that fork pull requests are not checked yet") |

Daily issue:

| ID | Text | Status |
|---|---|---|
| `issueTitle` | `Counterfact: agent check` | Spec |
| `issueMarker` | `<!-- counterfact-action:issue -->` (hidden) | Proposed |
| `sectionStart` / `sectionEnd` | `<!-- counterfact-agent:{base64url(agentName)} -->` / `<!-- /counterfact-agent -->` (hidden) | Proposed |
| `issueIntro` | ``Counterfact checks `{branch}` once a day when an agent's files have changed. This issue lists the latest findings for each agent in counterfact.yml.`` | Proposed |
| `agentCheckedAt` | ``Checked at commit `{shortSha}` on {date}.`` | Proposed |
| `noFindings` | `No problems found in the agent's files.` | Proposed |
| `unchangedNoSection` | ``The agent's files have not changed since the check recorded at commit `{shortSha}` on {date}. That check's findings are not listed here because this issue was created after it.`` | Proposed |
| `dailyUnavailable` | `The daily check on {date} could not run because Counterfact was unavailable.` | Proposed |
| `dailyNotChecked` | `The daily check on {date} did not run: ` followed by the same reason, `runsResume`, and `planLink` as `prNotChecked` | Proposed |
| `lastCheckNote` | ` The findings below are from the last check that ran.` (appended to the two lines above) | Proposed |

Annotations and log lines (`::error::`, `::warning::`, `::notice::`):

| ID | Kind | Text | Status |
|---|---|---|---|
| `configMissing` | error | `counterfact.yml was not found at the repository root. Add it with each agent's name and files, as shown in the Counterfact Action's README.` | Proposed |
| `configSyntax` | error | `counterfact.yml could not be read as YAML: {parserMessage} Fix the syntax, then run the check again.` | Proposed |
| `configVersion` | error | `counterfact.yml must contain version: 1.` | Proposed |
| `configAgents` | error | `counterfact.yml needs an agents list with at least one agent.` | Proposed |
| `configUnknownKey` | error | `counterfact.yml has an unknown key "{key}" in {where}. Remove it or correct its spelling.` | Proposed |
| `configName` | error | `Each agent in counterfact.yml needs a name of 1 to 200 characters on one line.` | Proposed |
| `configDuplicateName` | error | `Two agents in counterfact.yml are named "{name}". Give each agent a different name.` | Proposed |
| `configFileCount` | error | `Agent "{name}" in counterfact.yml lists {n} files. An agent can list 1 to 5 files.` | Proposed |
| `configRole` | error | `File {path} of agent "{name}" has the role "{role}". Use prompt, tools, model-calling code, config, or other.` | Proposed |
| `configPath` | error | `File path "{path}" of agent "{name}" must be relative to the repository root and must not contain .. segments.` | Proposed |
| `configDuplicatePath` | error | `Agent "{name}" lists {path} more than once.` | Proposed |
| `configFileMissing` | error | `Agent "{name}" lists {path}, but that file does not exist in this commit. Update counterfact.yml to match the agent's files.` | Proposed |
| `tokenEmpty` | error | `The token input is empty. Create a CI token in the Counterfact console and save it as the repository secret COUNTERFACT_TOKEN.` | Proposed |
| `prNumberInvalid` | error | `The pull-request input must be a pull request number, such as 42.` | Proposed |
| `cliInputError` | error | `Counterfact could not check {agentName}: {cliMessage}` | Proposed |
| `commentPermission` | error | `Counterfact could not post its comment because the workflow's token lacks permission. Add pull-requests: write under permissions in the workflow file.` | Proposed |
| `issuePermission` | error | `Counterfact could not update its issue because the workflow's token lacks permission. Add issues: write under permissions in the workflow file.` | Proposed |
| `failOnNew` | error | `This pull request adds {n} new Counterfact finding, and fail-on-new is true.` / `… adds {n} new Counterfact findings, …` | Proposed |
| `unavailableWarning` | warning | `Counterfact was unavailable, so {agentName} was not checked: {cliMessage}` | Proposed |
| `outOfRunsWarning` | warning | `Counterfact did not check {agentName}: {cliMessage}` | Proposed |
| `unexpected` | warning | `The Counterfact Action stopped unexpectedly, so this run was not checked: {message}` | Proposed |
| `commentFailed` | warning | `Counterfact checked this pull request but could not post its comment: {message}` | Proposed |
| `issueFailed` | warning | `Counterfact checked {branch} but could not update its issue: {message}` | Proposed |
| `noAgentFiles` | notice | `No agent files changed` | Spec |
| `unsupportedEvent` | notice | `Counterfact runs once a day, on /counterfact comments, and on manual runs, so this {eventName} run was skipped.` | Proposed |
| `notPullRequest` | notice | `/counterfact works only in pull request comments.` | Proposed |
| `notWriter` | notice | `{login} does not have write access to this repository, so the /counterfact request was ignored.` | Proposed |
| `prClosed` | notice | `Pull request {n} is closed, so it was not checked.` | Proposed |
| `baselineRecorded` | notice | `Recorded the {branch} baseline for {agentName}.` | Proposed |
| `baselineSuperseded` | notice | `A later check already recorded the {branch} baseline for {agentName}, so this result was saved without replacing it.` | Proposed |
| `baselineUnchanged` | notice | `{agentName} has not changed since its last recorded check, so no run was spent.` | Proposed |
| `unreadableOutput` | (message used inside `unavailableWarning`) | `Counterfact's output could not be read.` | Proposed |
| `timedOut` | (message used inside `unavailableWarning`) | `Counterfact did not finish within 15 minutes.` | Proposed |

Marketplace and README text (`action.yml` `name`/`description`, README) is also Proposed; Task 11 lists it.
