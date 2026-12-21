# Action wording

Status: **Approved** (December 18). Sources: December 18 Action plan, wording-approval-2026-12-18.md (Approvals), and wording-approval-2026-12-18-batch2.md (final text and Lead's decisions).

Every runtime string, metadata description, README paragraph, heading, and workflow comment below is **Approved**. `{…}` are placeholders; agent names, titles, and explanations are user or model content and are rendered through `toInertText`. Finding titles are the console's display titles (`findingPresentation({ title, headline, ifLeft }).displayTitle`), supplied by the CLI. Dates and times are Pacific (`America/Los_Angeles`): `{date}` is like `December 18, 2026`, and `{resetTime}` is `{Month D} at {time}`, like `January 1 at 12:00 AM`. All entries live in `src/copy.mjs` under the IDs below.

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
| `idTokenPermission` | error | `Counterfact could not sign in because the workflow cannot request a GitHub identity token. Add id-token: write under permissions in the workflow file.` | Proposed (replaces `tokenEmpty`) |
| `notConnected` | comment, issue, job summary | `[Connect this repository to a Counterfact account]({connectUrl}) to start checks.` | Proposed |
| `notConnectedNotice` | notice | `Connect this repository to a Counterfact account to start checks: {connectUrl}` | Proposed |
| `signInUnavailable` | warning | `Counterfact could not sign in, so nothing was checked: {message}` | Proposed |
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

## Task 11 metadata and README (Approved)

The tables identify each approved item in the exact snapshots below. Batch 2's final text and Lead's decisions apply; R8 includes the approved first-check run sentence, and R22 includes the approved MIT sentence. The optional Free-plan sentence and optional GitHub CLI setup step are omitted.

| ID | Location or text | Status |
|---|---|---|
| A1 | Action name: Counterfact | Approved |
| A2 | Action description, Marketplace description, and README tagline | Approved |
| A3 | token input description | Approved |
| A4 | mode input description | Approved |
| A5 | fail-on-new input description | Approved |
| A6 | allowed output description | Approved |
| A7 | kind output description | Approved |
| A8 | pull-request output description | Approved |
| A9 | workflow_dispatch input description | Approved |
| A10 | Workflow cron comment: 14:23 UTC, 6:23 AM Pacific in winter, 7:23 AM in summer | Approved |
| M1 | Marketplace name: Counterfact; fallback: Counterfact Agent Check | Approved |
| R1 | README headings | Approved |
| R2 | Introduction | Approved |
| R3 | Publication status paragraph removed | Approved |
| R4 | Configuration setup lead-in | Approved |
| R5 | Agent names, files, roles, recorded checks, and paths | Approved |
| R6 | CI token setup | Approved |
| R7 | Workflow setup lead-in | Approved |
| R8 | First recorded check; each agent's first check uses one run (F5) | Approved |
| R9 | Two-job workflow and checkout instructions | Approved |
| R10 | Daily checks and runs used | Approved |
| R11 | Issue updates | Approved |
| R12 | Command alone on the first line and request permissions | Approved |
| R13 | Changed agents, drafts, closed pull requests, forks, and new requests | Approved |
| R14 | Gate and concurrency behavior | Approved |
| R15 | Recorded comparison and finding text | Approved |
| R16 | Input table (A3 to A5) | Approved |
| R17 | Output table (A6 to A8) | Approved |
| R18 | Workflow token permissions | Approved |
| R19 | Errors and fail-on-new | Approved |
| R20 | Service failures, timeouts, and out-of-runs outcomes (two paragraphs) | Approved |
| R21 | Development commands and fixture-only tests | Approved |
| R22 | MIT license sentence (F3) | Approved |

### action.yml

```yaml
name: Counterfact
# Approved wording; see docs/action-strings.md.
description: Check an agent's prompt, tools, and configuration once a day and on request in pull requests.
author: Counterfact Labs
branding: { icon: check-circle, color: blue }
inputs:
  token:
    description: A Counterfact CI token stored as a repository secret. Leave it empty to sign in with the workflow's GitHub identity token.
    required: false
  mode:
    description: Use gate to accept or reject the request without checking out files or starting an analysis. Use check to start the check.
    default: "check"
  fail-on-new:
    description: Fail the job when a requested pull request check reports new findings.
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
    - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
      with:
        node-version: 22
        package-manager-cache: false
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
      uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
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

Counterfact keeps the default branch's latest findings in one issue titled **Counterfact: agent check**. When someone requests a check on a pull request, Counterfact reports new and fixed findings in one comment, with explanations in collapsed sections. Each finding uses the same title as the Counterfact console, without a severity label. The only external link is the link to the plan page, shown when the account has no runs left.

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

Give each agent a different name. Each agent can list 1 to 5 files, relative to the repository root, with the roles `prompt`, `tools`, `model-calling code`, `config`, or `other`. Counterfact matches recorded checks by agent name, so a renamed agent starts without a recorded check. Each path names one file, and glob patterns are not supported.

The workflow signs in to Counterfact with its GitHub identity token, so it needs no secret. The `id-token: write` permission below allows that. Each repository is connected to one Counterfact account, and only an admin of the repository on GitHub can connect it.

Add `.github/workflows/counterfact.yml`:

```yaml
name: Counterfact
on:
  schedule:
    - cron: "23 14 * * *"   # once a day at 14:23 UTC (6:23 AM Pacific in winter, 7:23 AM in summer)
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
  id-token: write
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
      group: counterfact-${{ needs.gate.outputs.kind }}-${{ needs.gate.outputs.pull-request || 'default-branch' }}
      cancel-in-progress: ${{ needs.gate.outputs.kind == 'pull_request' }}
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: counterfact-labs/counterfact-action@v1
```

Commit both files to the default branch. Then start the workflow once by hand, leaving the pull request number empty. The first run posts a link in the issue and in the job summary: open it, sign in to Counterfact, and connect the repository to your account. Then start the workflow by hand again to record the first check of each agent and create the issue. Each agent's first check uses one run.

A repository that already saves a Counterfact CI token as the secret `COUNTERFACT_TOKEN` can keep passing it as the `token` input under `with:`, and the Action then uses the token instead.

Keep both jobs, and do not add a checkout step. The gate job accepts or rejects the request before the check job enters its concurrency group. Gate mode needs no Counterfact token, checks out no files, and uses no run. The check job sets up Node 22, checks the request again, and checks out the accepted commit itself. Do not use `pull_request_target`.

## Daily checks

The workflow starts at 14:23 UTC each day and asks Counterfact to check every agent in `counterfact.yml` on the default branch. Counterfact first compares each agent's files with its last recorded check, and an agent whose files have not changed uses no run. Each analysis uses one run from the account's plan. When the account has no runs left, the remaining agents wait for a later daily check.

The issue lists the latest recorded findings for each agent, in the order of `counterfact.yml`. When Counterfact is unavailable or the account has no runs left, the issue keeps the previous findings and adds a line that says why. The line goes away after the next daily check that succeeds. If two daily checks finish out of order, the issue keeps the findings of the check that started later. Counterfact keeps updating a closed issue without reopening it, and if the issue is deleted, Counterfact creates a new one on the next daily check. Removing an agent from `counterfact.yml` removes its section.

## Requested pull request checks

To request a check, someone with admin, maintain, or write access comments `/counterfact` on the pull request, with the command alone on the first line; other lines can follow. Someone with that access can also start the workflow by hand with the pull request number. Counterfact ignores requests from people without write access and does not reply to them.

Counterfact checks only the agents whose files the pull request changes, and it checks draft pull requests too. It skips closed pull requests and pull requests from forks, and on a fork's pull request it posts a comment saying that forks are not checked yet. A newer accepted request on the same pull request cancels a queued or running check. Pushing new commits does not start another check.

Requests from people without write access, comments from bots, and rejected commands cannot cancel an accepted check. Daily checks share one concurrency group, so a daily check waits for a running one to finish instead of overlapping or cancelling it. When several daily checks wait, GitHub keeps only the newest. The gate job posts the fork reply without entering the check job's concurrency group.

The comment names the checked commit and compares its findings with the default branch's recorded check. When the default branch has no recorded check, the comment lists every finding. When the default branch changed the agent's files after its recorded check, the comment says that the comparison uses the older check. The comment includes finding titles, paths, and explanations, and it does not link to results in the console.

## Inputs and outcomes

| Input | Required | Default | Meaning |
|---|---|---|---|
| `token` | No | | A Counterfact CI token stored as a repository secret. Leave it empty to sign in with the workflow's GitHub identity token. |
| `mode` | No | `check` | Use `gate` to accept or reject the request without checking out files or starting an analysis. Use `check` to start the check. |
| `fail-on-new` | No | `false` | Fail the job when a requested pull request check reports new findings. |

| Output | Meaning |
|---|---|
| `allowed` | Whether the request is allowed to run a check, as `true` or `false`. |
| `kind` | The request kind, `daily`, `pull_request`, `skip`, or `invalid`. |
| `pull-request` | The accepted pull request number, or an empty string. |

The Action uses the workflow's own token, `github.token`, which needs `contents: read`, `issues: write`, and `pull-requests: write`.

The check job fails, with an error that says how to fix the problem, when `counterfact.yml` is missing or invalid, the token is missing or rejected, the pull request number is invalid, the CLI reports an input error, or the workflow cannot write the comment or issue. With `fail-on-new: 'true'`, the check job also fails when a requested pull request check reports new findings. The `fail-on-new` setting does not create a required status check on the pull request commit. Daily checks ignore `fail-on-new`, and when the default branch has no recorded check, no finding counts as new.

When Counterfact is unavailable, the Action retries each agent for up to 5 minutes, then reports a warning and lets the job succeed, so a Counterfact outage never fails a pull request check. Each agent's check stops after 15 minutes. The Action starts no new agent after 25 minutes, which leaves time to post results before the job's 30-minute timeout, and the remaining agents wait for the next check.

When the account has no runs left, the Action does not retry. It reports a warning with the date and time runs are available again and a link to the plan page, and the job succeeds. Unexpected errors in the Action also report a warning and let the job succeed.

## Development

Use Node 22 or later, and run `npm ci`, `npm test`, `npm run typecheck`, and `npm run lint`. The tests use contract fixtures, child processes, and a local GitHub API server, and they start no real analysis, so they use no run.

Counterfact is released under the MIT license.

## Review diagnostics (Approved)

| ID | Text | Status |
|---|---|---|
| `githubPagesIncomplete` | GitHub returned more pages than the Counterfact Action can read in one check. | Approved |
| `githubPaginationInvalid` | GitHub returned a pagination link outside this repository. | Approved |
| `runTimeLimit` | `Counterfact reached this check's 25-minute time limit, so {agentName} was not checked.` | Approved |

## Action gate follow-up (Approved)

The metadata and README snapshots above include every approved input description, output description, table label, and paragraph for the two-job workflow.

| ID | Kind | Text | Status |
|---|---|---|---|
| `modeInvalid` | error | `The mode input must be check or gate.` | Approved |

The `gate` job starts without concurrency, checkout, or a Counterfact token. Only `allowed: 'true'` starts `check`. Daily checks share one group and wait rather than cancel; accepted pull request groups use the validated number. Authorized fork replies retain the approved `fork`, `commentPermission`, and `commentFailed` wording above.

## Release review follow-up (Approved December 19)

These strings and README changes were added after the CI review and approved on December 19, 2026. The README and workflow snapshots above already include them.

| ID | Kind | Text | Status |
|---|---|---|---|
| `cliUnavailable` | error | `The Counterfact CLI {version} could not be installed from npm, so nothing was checked. Run the job again, and check that the runner can reach the npm registry.` | Approved |
| `configPathLength` | error | `A file path of agent "{name}" in counterfact.yml is longer than 512 characters. Shorten the path or move the file.` | Approved |
| R11 | Issue updates, added sentences | `The line goes away after the next daily check that succeeds. If two daily checks finish out of order, the issue keeps the findings of the check that started later.` | Approved |
| R14 | Gate and concurrency behavior, replaced sentences | `Daily checks share one concurrency group, so a daily check waits for a running one to finish instead of overlapping or cancelling it. When several daily checks wait, GitHub keeps only the newest.` | Approved |
| Workflow | Daily concurrency group | `counterfact-${{ needs.gate.outputs.kind }}-${{ needs.gate.outputs.pull-request \|\| 'default-branch' }}`, with `cancel-in-progress` true only for pull requests | Approved |
