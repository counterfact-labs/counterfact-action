# Action wording

Status: runtime copy Approved; README and metadata approval sweep continues in Task 3. Sources: December 18 Action plan, wording-approval-2026-12-18.md (Approvals), and wording-approval-2026-12-18-batch2.md (final text and Lead's decisions).

Runtime strings below are **Approved**. `{…}` are placeholders; agent names, titles, and explanations are user or model content and are rendered through `toInertText`. Finding titles are the console's display titles (`findingPresentation({ title, headline, ifLeft }).displayTitle`), supplied by the CLI. Dates and times are Pacific (`America/Los_Angeles`): `{date}` is like `December 18, 2026`, and `{resetTime}` is `{Month D} at {time}`, like `January 1 at 12:00 AM`. All entries live in `src/copy.mjs` under the IDs below.

Shared by the comment and the issue:

| ID | Text | Status |
|---|---|---|
| `agentHeading` | `### {agentName}` | Approved |
| `findingLine` | ``- {title} (`{file}`, line {line})``; without a line ``- {title} (`{file}`)``; without a file `- {title}` | Approved |
| `explanationSummary` | `<details><summary>Explanation</summary>` … `</details>` | Approved |
| `findingsHeading` | `**Findings**` | Approved |
| `omittedExplanations` | `{n} more explanation was left out because this text reached GitHub's size limit.` / `{n} more explanations were left out …` | Approved |
| `runsExhausted` | `the account has used all its Counterfact runs for this period.` (same wording as the CLI's fallback string) | Approved |
| `dailyRunLimit` | `the account has used today's Counterfact run.` (same wording as the CLI's fallback string) | Approved |
| `legacyDailyLimit` | `the account's daily Counterfact limit was reached.` (for `beta_daily_limit`; from the spec 7 item 1 sentence) | Approved |
| `runsResume` | ` Runs are available again on {resetTime} Pacific.` (only when `resetsAt` is known) | Approved |
| `planLink` | ` The account owner can upgrade on the [plan page]({planUrl}).` (only when `planUrl` is an https URL; the only link anywhere) | Approved |

Pull request comment:

| ID | Text | Status |
|---|---|---|
| `marker` | `<!-- counterfact-action -->` (hidden) | Approved |
| `title` | `## Counterfact` | Approved |
| `checkedCommit` | ``Counterfact checked commit `{shortSha}`.`` | Approved |
| `newHeading` | `**New in this pull request**` | Approved |
| `fixedHeading` | `**Fixed by this pull request**` | Approved |
| `noNew` | `No new problems found in the agent's files.` | Approved |
| `noBaseline` | `` `{branch}` has no recorded Counterfact check for this agent yet, so this list shows every finding in this pull request's version of the agent's files. `` | Approved |
| `staleBaseline` | ``This comparison uses the findings recorded for `{branch}` at commit `{shortSha}`. The agent's files on `{branch}` changed after that commit, so some findings listed as new or fixed may come from those later changes.`` | Approved |
| `unavailable` | `Counterfact was unavailable; this pull request was not checked.` | Approved |
| `prNotChecked` | `This pull request was not checked: ` followed by `runsExhausted`, `dailyRunLimit`, or `legacyDailyLimit`, then `runsResume` and `planLink` when known | Approved (replaces the spec 7 item 1 sentence, which named the beta daily limit) |
| `notChanged` | ``This pull request does not change the agent files listed in counterfact.yml, so commit `{shortSha}` was not checked.`` | Approved |
| `fork` | `Counterfact does not check pull requests from forks yet.` (comment and notice) | Approved (spec: "a notice that fork pull requests are not checked yet") |

Daily issue:

| ID | Text | Status |
|---|---|---|
| `issueTitle` | `Counterfact: agent check` | Approved |
| `issueMarker` | `<!-- counterfact-action:issue -->` (hidden) | Approved |
| `sectionStart` / `sectionEnd` | `<!-- counterfact-agent:{base64url(agentName)} -->` / `<!-- /counterfact-agent -->` (hidden) | Approved |
| `issueIntro` | ``Counterfact checks `{branch}` once a day when an agent's files have changed. This issue lists the latest findings for each agent in counterfact.yml.`` | Approved |
| `agentCheckedAt` | ``Counterfact checked commit `{shortSha}` on {date}.`` | Approved |
| `noFindings` | `No problems found in the agent's files.` | Approved |
| `unchangedNoSection` | ``The agent's files have not changed since the check recorded at commit `{shortSha}` on {date}. That check's findings are not listed here because this issue was created after it.`` | Approved |
| `dailyUnavailable` | `The daily check on {date} could not run because Counterfact was unavailable.` | Approved |
| `dailyNotChecked` | `The daily check on {date} did not run: ` followed by the same reason, `runsResume`, and `planLink` as `prNotChecked` | Approved |
| `lastCheckNote` | ` The findings below are from the last check that ran.` (appended to the two lines above) | Approved |

Annotations and log lines (`::error::`, `::warning::`, `::notice::`):

| ID | Kind | Text | Status |
|---|---|---|---|
| `configMissing` | error | `counterfact.yml was not found at the repository root. Add it with each agent's name and files, as shown in the Counterfact Action's README.` | Approved |
| `configSyntax` | error | `counterfact.yml could not be read as YAML: {parserMessage} Fix the syntax, then run the check again.` | Approved |
| `configVersion` | error | `counterfact.yml must contain version: 1.` | Approved |
| `configAgents` | error | `counterfact.yml needs an agents list with at least one agent.` | Approved |
| `configUnknownKey` | error | `counterfact.yml has an unknown key "{key}" in {where}. Remove it or correct its spelling.` | Approved |
| `configName` | error | `Each agent in counterfact.yml needs a name of 1 to 200 characters on one line.` | Approved |
| `configDuplicateName` | error | `Two agents in counterfact.yml are named "{name}". Give each agent a different name.` | Approved |
| `configFileCount` | error | `Agent "{name}" in counterfact.yml lists {n} files. An agent can list 1 to 5 files.` | Approved |
| `configRole` | error | `File {path} of agent "{name}" has the role "{role}". Use prompt, tools, model-calling code, config, or other.` | Approved |
| `configPath` | error | `File path "{path}" of agent "{name}" must be relative to the repository root and must not contain .. segments.` | Approved |
| `configDuplicatePath` | error | `Agent "{name}" lists {path} more than once.` | Approved |
| `configFileMissing` | error | `Agent "{name}" lists {path}, but that file does not exist in this commit. Update counterfact.yml to match the agent's files.` | Approved |
| `tokenEmpty` | error | `The token input is empty. Create a CI token in the Counterfact console and save it as the repository secret COUNTERFACT_TOKEN.` | Approved |
| `prNumberInvalid` | error | `The pull-request input must be a pull request number, such as 42.` | Approved |
| `cliInputError` | error | `Counterfact could not check {agentName}: {cliMessage}` | Approved |
| `commentPermission` | error | `Counterfact could not post its comment because the workflow's token lacks permission. Add pull-requests: write under permissions in the workflow file.` | Approved |
| `issuePermission` | error | `Counterfact could not update its issue because the workflow's token lacks permission. Add issues: write under permissions in the workflow file.` | Approved |
| `failOnNew` | error | `This pull request adds {n} new Counterfact finding, and fail-on-new is true.` / `… adds {n} new Counterfact findings, …` | Approved |
| `unavailableWarning` | warning | `Counterfact was unavailable, so {agentName} was not checked: {cliMessage}` | Approved |
| `outOfRunsWarning` | warning | `Counterfact did not check {agentName}: {cliMessage}` | Approved |
| `unexpected` | warning | `The Counterfact Action stopped unexpectedly, so nothing was checked: {message}` | Approved |
| `commentFailed` | warning | `Counterfact checked this pull request but could not post its comment: {message}` | Approved |
| `issueFailed` | warning | `Counterfact checked {branch} but could not update its issue: {message}` | Approved |
| `noAgentFiles` | notice | `No agent files changed` | Approved |
| `unsupportedEvent` | notice | `Counterfact checks once a day, on a /counterfact comment, or when the workflow is started by hand, so it ignored this {eventName} event.` | Approved |
| `notPullRequest` | notice | `/counterfact works only in pull request comments.` | Approved |
| `notWriter` | notice | `{login} does not have write access to this repository, so the /counterfact request was ignored.` | Approved |
| `prClosed` | notice | `Pull request {n} is closed, so it was not checked.` | Approved |
| `baselineRecorded` | notice | `Counterfact recorded a check of {agentName} on {branch}.` | Approved |
| `baselineSuperseded` | notice | `A later check of {agentName} on {branch} was already recorded, so this check was saved without replacing it.` | Approved |
| `baselineUnchanged` | notice | `{agentName} has not changed since its last recorded check, so no run was used.` | Approved |
| `unreadableOutput` | (message used inside `unavailableWarning`) | `Counterfact's output could not be read.` | Approved |
| `timedOut` | (message used inside `unavailableWarning`) | `Counterfact did not finish within 15 minutes.` | Approved |

Marketplace and README text (`action.yml` `name`/`description`, README) is also Proposed; Task 11 lists it.

## Task 11 metadata and README (Proposed)

All prose, headings, input descriptions, workflow descriptions, and comments below are pending Arya’s approval. MIT, the Marketplace name and fallback, and 14:23 UTC follow the accepted decisions.

### action.yml

```yaml
name: Counterfact
# Proposed wording; see docs/action-strings.md.
description: Check an agent's prompt, tools, and configuration once a day and on request in pull requests.
author: Counterfact Labs
branding: { icon: check-circle, color: blue }
inputs:
  token:
    description: A Counterfact CI token, stored as a repository secret. Required for check mode.
    required: false
  mode:
    description: Use gate to accept or reject the request without checking out files or running an analysis. Use check to run the check.
    default: "check"
  fail-on-new:
    description: Fail a requested pull request check when the pull request adds findings.
    default: "false"
outputs:
  allowed:
    description: Whether the request is allowed to run a check, as true or false.
    value: ${{ steps.gate.outputs.allowed }}
  kind:
    description: The request kind, daily, pull_request, skip, or invalid.
    value: ${{ steps.gate.outputs.kind }}
  pull-request:
    description: The accepted pull request number, or an empty string.
    value: ${{ steps.gate.outputs.pull-request }}
runs:
  using: composite
  steps:
    - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
      with:
        node-version: 22
    - shell: bash
      working-directory: ${{ github.action_path }}
      run: npm ci --omit=dev --ignore-scripts --no-audit --no-fund
    - id: gate
      shell: bash
      env:
        CF_ACTION_MODE: ${{ inputs.mode }}
        CF_ACTION_GITHUB_TOKEN: ${{ github.token }}
      run: node "$GITHUB_ACTION_PATH/src/gate.mjs"
    - if: steps.gate.outputs.checkout == 'true'
      uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
      with:
        ref: ${{ steps.gate.outputs.ref }}
        persist-credentials: false
    - if: inputs.mode != 'gate'
      shell: bash
      env:
        CF_ACTION_TARGET: ${{ steps.gate.outputs.target }}
        CF_ACTION_TOKEN: ${{ inputs.token }}
        CF_ACTION_FAIL_ON_NEW: ${{ inputs.fail-on-new }}
        CF_ACTION_GITHUB_TOKEN: ${{ github.token }}
      run: node "$GITHUB_ACTION_PATH/src/main.mjs"
```

### README.md

# Counterfact

Check an agent's prompt, tools, and configuration once a day and on request in pull requests.

Counterfact keeps the default branch's latest findings in one issue titled **Counterfact: agent check**. A requested pull request check reports new and fixed findings in one comment, with explanations in collapsed sections. Findings have no severity labels, and the only external link is the plan link when the workspace has no runs left.

This repository is prepared for publication. The CLI range in `src/cli.mjs` is a placeholder until the CI CLI is released. The workflow below uses the planned `v1` release.

## Setup

Add `counterfact.yml` at the repository root:

```yaml
version: 1
agents:
  - name: Counterfact skill
    files:
      - path: skills/counterfact/SKILL.md
        role: prompt
```

Give each agent a different name. Each agent can list 1 to 5 files, relative to the repository root, with the roles `prompt`, `tools`, `model-calling code`, `config`, or `other`. Names identify baselines, so renaming an agent starts a separate baseline. Paths identify files, with no glob patterns.

Create a CI token in the Counterfact console and save it as the repository secret `COUNTERFACT_TOKEN`.

Add `.github/workflows/counterfact.yml`:

```yaml
name: Counterfact
on:
  schedule:
    - cron: "23 14 * * *"   # once a day, 6:23 AM Pacific standard time
  issue_comment:
    types: [created]
  workflow_dispatch:
    inputs:
      pull-request:
        description: Pull request number to check. Leave empty to check the default branch.
        required: false
permissions:
  contents: read
  issues: write
  pull-requests: write
jobs:
  gate:
    if: github.event_name != 'issue_comment' || contains(github.event.comment.body, '/counterfact')
    runs-on: ubuntu-latest
    outputs:
      allowed: ${{ steps.request.outputs.allowed }}
      kind: ${{ steps.request.outputs.kind }}
      pull-request: ${{ steps.request.outputs.pull-request }}
    steps:
      - id: request
        uses: counterfact-labs/counterfact-action@v1
        with:
          mode: gate
  check:
    needs: gate
    if: needs.gate.outputs.allowed == 'true'
    concurrency:
      group: counterfact-${{ needs.gate.outputs.kind }}-${{ needs.gate.outputs.pull-request || github.run_id }}
      cancel-in-progress: ${{ needs.gate.outputs.kind == 'pull_request' }}
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: counterfact-labs/counterfact-action@v1
        with:
          token: ${{ secrets.COUNTERFACT_TOKEN }}
```

Commit the configuration and workflow to the default branch. Run the workflow once by hand, leaving the pull request number empty, to record the first baseline and create the issue.

Keep both jobs, with no checkout step. The gate job accepts or rejects the request before the check job enters its concurrency group. Gate mode needs no Counterfact token, checks out no files, and spends no run. The check job sets up Node 22, checks the request again, and checks out the accepted target commit itself. Do not use `pull_request_target`.

## Daily checks

The workflow runs at 14:23 UTC. It asks Counterfact to record every configured agent on the default branch. The server checks whether each agent's files changed since its last recorded check; unchanged agents spend no run. An analysis uses one run from the workspace's subscription. If one agent exhausts the available runs, later agents wait for another check.

The issue keeps the latest recorded findings for each agent, in configuration order. Outages and run limits retain the previous findings with a status line. A closed issue keeps being updated and stays closed. A deleted issue is recreated on the next daily run. Removing an agent removes its section.

## Requested pull request checks

Someone with admin, maintain, or write access can comment `/counterfact` on a pull request. Put the command on the first line. Additional lines can follow. Alternatively, run the workflow by hand with a pull request number. Requests from people without write access are ignored with no reply.

Only agents with changed files are checked. Draft pull requests can be checked. Closed pull requests and forks are skipped; forks get a comment explaining the limitation. A newer accepted request on the same pull request cancels a queued or running check. A push alone does not start another check.

Requests from people without write access, bot comments, and rejected commands cannot cancel an accepted check. Daily checks use a separate concurrency group for each workflow run and never cancel another check. Fork replies are posted by the gate job without entering check concurrency.

The comment names the checked commit and compares its findings with the default branch's recorded baseline. Without a baseline, it lists every finding. If the default branch changed the agent's files after the recorded baseline, the comment explains the older comparison. Finding titles, paths, and explanations stay in GitHub; the Action does not render console result links.

## Inputs and outcomes

| Input | Required | Default | Meaning |
|---|---|---|---|
| `token` | For check mode | | A Counterfact CI token, stored as a repository secret. |
| `mode` | No | `check` | Use `gate` to accept or reject the request without checking out files or running an analysis. Use `check` to run the check. |
| `fail-on-new` | No | `false` | Fail a requested pull request check when the pull request adds findings. |

| Output | Meaning |
|---|---|
| `allowed` | Whether the request is allowed to run a check, as `true` or `false`. |
| `kind` | The request kind, `daily`, `pull_request`, `skip`, or `invalid`. |
| `pull-request` | The accepted pull request number, or an empty string. |

The workflow token comes from `github.token`. The workflow needs `contents: read`, `issues: write`, and `pull-requests: write`.

A missing or invalid configuration, missing or rejected token, invalid pull request number, CLI input error, or missing permission to write the comment or issue fails the run with a fix message. With `fail-on-new: 'true'`, new findings from a comparison also fail the requested workflow run. This does not create a required status check on the pull request commit. Daily checks do not use `fail-on-new`, and first checks without a baseline do not count all findings as new.

Service failures retry with backoff for up to five minutes per agent, then warn and succeed. A CLI process has a 15-minute timeout. The agent loop has a 25-minute budget, with time reserved for posting results before the documented 30-minute job timeout. Agents that do not fit wait for another check. Out-of-runs refusals are not retried; they warn and succeed, with the server's reset time and plan link when available. Unexpected Action errors warn and succeed. Counterfact outages do not fail a pull request check.

## Development

Use Node 22 or later. Run `npm ci`, `npm test`, `npm run typecheck`, and `npm run lint`. Tests use contract fixtures, child processes, and a local GitHub API server. They do not run a paid analysis. Proposed text is listed in [the wording document](docs/action-strings.md) for Arya's approval.

MIT license. Marketplace name: Counterfact, with Counterfact Agent Check as the fallback if that name is unavailable.

## Review diagnostics (Approved)

| ID | Text | Status |
|---|---|---|
| `githubPagesIncomplete` | GitHub returned more pages than the Counterfact Action can read in one check. | Approved |
| `githubPaginationInvalid` | GitHub returned a pagination link outside this repository. | Approved |
| `runTimeLimit` | `Counterfact reached this check's 25-minute time limit, so {agentName} was not checked.` | Approved |

## Action gate follow-up (Proposed)

The Task 11 metadata and README snapshots above include every new or changed input description, output description, table label, and paragraph for the two-job workflow. All remain pending Arya's approval. They replace the earlier single-job workflow and its disclosed cancellation limitation.

| ID | Kind | Text | Status |
|---|---|---|---|
| `modeInvalid` | error | `The mode input must be check or gate.` | Approved |

The `gate` job runs without concurrency, checkout, or a Counterfact token. Only `allowed: 'true'` starts `check`. Daily groups include the workflow run ID; accepted pull request groups use the validated number. Authorized fork replies retain the existing `fork`, `commentPermission`, and `commentFailed` wording above.
