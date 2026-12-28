# Action wording

Status: **Approved** (December 18). Sources: December 18 Action plan, wording-approval-2026-12-18.md (Approvals), and wording-approval-2026-12-18-batch2.md (final text and Lead's decisions).

The December 18 and December 19 approvals apply only to entries explicitly marked **Approved** below. The snapshots include the later approved changes recorded below. The December 21 once-per-period section has its own approval record below, under Arya's December 18 delegation to Claude. `{…}` are placeholders; agent names, titles, consequences (`ifLeft`), and explanations are user or model content and are rendered through `toInertText`. Finding titles are the console's display titles (`findingPresentation({ title, headline, ifLeft }).displayTitle`), supplied by the CLI. Dates and times are Pacific (`America/Los_Angeles`): `{date}` is like `December 18, 2026`, and `{resetTime}` is `{Month D} at {time}`, like `January 1 at 12:00 AM`. All entries live in `src/copy.mjs` under the IDs below.

Shared by the comment and the issue:

| ID | Text | Status |
|---|---|---|
| `agentHeading` | `### {agentName}` | Approved |
| `priorityHigh` / `priorityMedium` / `priorityLow` | `High` / `Medium` / `Low` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `findingLine` | `**{priority}** · {title}`; without a priority `{title}` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `findingLocation` | `` `{file}`, line {line} ``; without a line `` `{file}` ``; omitted when the file is null | Approved (Claude, under the December 18, 2026 wording delegation) |
| `findingIfLeft` | `If left: {ifLeft}`; omitted without a non-empty `ifLeft` string | Approved (Claude, under the December 18, 2026 wording delegation) |
| `explanationSummary` | `<details><summary>Why</summary>` … `</details>` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `findingsHeading` | `**Findings**` | Approved |
| `omittedExplanations` | `{n} more explanation was left out because this text reached GitHub's size limit.` / `{n} more explanations were left out …` | Approved |
| `runsExhausted` | `the account has used all its Counterfact runs for this period.` (legacy reason with the switch off; also the fallback when the default mode has no server message) | Approved template; changed default use is approved below |
| `dailyRunLimit` | `the account has used today's Counterfact run.` (legacy reason with the switch off; also the fallback when the default mode has no server message) | Approved template; changed default use is approved below |
| `legacyDailyLimit` | `the account's daily Counterfact limit was reached.` (legacy reason for `beta_daily_limit` with the switch off; also the fallback when the default mode has no server message) | Approved template; changed default use is approved below |
| `runsResume` | ` Runs are available again on {resetTime} Pacific.` (with known `resetsAt`, in legacy output or the default fallback; server messages own their reset sentence) | Approved template; changed default use is approved below |
| `planLink` | ` [Choose a plan]({planUrl}).` (in every mode, with a validated https `planUrl`; each plan URL is linked once per comment) | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| `planLinkPlain` | `Choose a plan: {planUrl}` (job annotation only, which shows no Markdown; when the message already says "choose a plan", the URL follows those words after a colon instead, so the link appears once) | Approved 2026-12-25 (Claude, under the December 18, 2026 wording delegation, CI-40) |

Finding layout A (December 21): **Approved (Claude, under the December 18, 2026 wording delegation)**. Every list sorts findings High, Medium, Low, then unlabeled, retaining the CLI's order within each group. Severity `critical` or `high` maps to High, `medium` maps to Medium, and `low` maps to Low. Missing, null, or unknown severity omits the label and separator. Blocks have no bullets and are separated by a blank line. Lines within a block use a trailing backslash for a GitHub hard line break. Locations retain `codeText` escaping, and explanations retain their existing text handling.

The issue's agent sections, the pull request's New and Fixed sections, and the no-baseline Findings list use this block snapshot:

```markdown
**High** · Fern can tell customers their return window is 30 days when it is 45.\
`agents/add-and-fix/system_prompt.md`, line 13\
If left: customers with valid returns are turned away.

<details><summary>Why</summary>

The prompt says 30 days. The policy allows 45 days.

</details>
```

An older CLI finding without a severity, file, or consequence has this shape:

```markdown
A rule is missing.

<details><summary>Why</summary>

Add a rule.

</details>
```

Pull request comment:

| ID | Text | Status |
|---|---|---|
| `marker` | `<!-- counterfact-action -->` (hidden) | Approved |
| `title` | `## Counterfact` | Approved |
| `checkedCommit` | ``Counterfact checked commit `{shortSha}`.`` | Approved |
| `newHeading` | `**New in this pull request**` | Approved |
| `fixedHeading` | `**Fixed by this pull request**` | Approved |
| `noNew` | `No new problems found in the agent's files.` | Approved |
| `noBaseline` | `` `{branch}` has no recorded CI check for this agent yet, so this list shows every finding in this pull request's version of the agent's files. Comparisons with `{branch}` start after its first CI check, and a Counterfact CLI analysis of `{branch}` does not count as one. `` | Approved; reworded 2026-12-25 (Claude, under the December 18, 2026 wording delegation, E2E-6 B) |
| `staleBaseline` | ``This comparison uses the findings recorded for `{branch}` at commit `{shortSha}`. The agent's files on `{branch}` changed after that commit, so some findings listed as new or fixed may come from those later changes.`` | Approved |
| `unavailable` | `Counterfact was unavailable; this pull request was not checked.` | Approved |
| `resultUnreadableComment` | `Counterfact analyzed this agent, but the Action could not read the result. The workflow run's log links to the full results.` | Approved 2026-12-23 (Claude, under the December 18, 2026 wording delegation) |
| `prNotChecked` | `This pull request was not checked: ` with `CF_ACTION_RUNOUT_ONCE=false`, followed by `runsExhausted`, `dailyRunLimit`, or `legacyDailyLimit`, then `runsResume` and `planLink` when known | Approved (replaces the spec 7 item 1 sentence, which named the beta daily limit) |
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
| `unchangedNoSection` | ``The agent's files have not changed since the check recorded at commit `{shortSha}` on {date}. That check's findings are not listed in this issue. They appear here after the agent's files change and Counterfact checks the agent again.`` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `dailyUnavailable` | `The daily check on {date} could not run because Counterfact was unavailable.` | Approved |
| `dailyNotChecked` | `The daily check on {date} did not run: ` with `CF_ACTION_RUNOUT_ONCE=false`, followed by the same reason, `runsResume`, and `planLink` as `prNotChecked`; default daily-limit output uses the server explanation and `planLink` when known | Approved template; changed default use is approved below |
| `lastCheckNote` | ` The findings below are from the last check that ran.` (appended to the two lines above) | Approved template; changed default use is approved below |

Annotations and log lines (`::error::`, `::warning::`, `::notice::`):

| ID | Kind | Text | Status |
|---|---|---|---|
| `configMissing` | error | `counterfact.yml was not found at the repository root. Add it with each agent's name and files, as shown in the Counterfact Action's README.` | Approved |
| `configSyntax` | error | `counterfact.yml could not be read as YAML: {parserMessage}. Fix the syntax, then run the check again.` ({parserMessage} is the parser's first line without its closing colon) | Approved; punctuation fixed 2026-12-25 (Claude, under the December 18, 2026 wording delegation, CI-45) |
| `configVersion` | error | `counterfact.yml must contain version: 1.` | Approved |
| `configAgents` | error | `counterfact.yml needs an agents list with at least one agent.` | Approved |
| `configUnknownKey` | error | `counterfact.yml has an unknown key "{key}" in {where}. Remove it or correct its spelling.` | Approved |
| `configName` | error | `Each agent in counterfact.yml needs a name of 1 to 200 characters on one line.` | Approved |
| `configDuplicateName` | error | `Two agents in counterfact.yml are named "{name}". Give each agent a different name.` | Approved |
| `configLegacyFileCount` | error, with `CF_CI_FILE_PICKING=0` | `Agent "{name}" in counterfact.yml lists {n} files. An agent can list 1 to 5 files.` | Approved |
| `configFileCount` | error | `Agent "{name}" in counterfact.yml lists {n} files and folders. An agent can list 1 to 200 files and folders.` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `configRole` | error | `File {path} of agent "{name}" has the role "{role}". Use prompt, tools, model-calling code, config, or other.` | Approved |
| `configPath` | error | `File path "{path}" of agent "{name}" must be relative to the repository root and must not contain .. segments.` | Approved |
| `configDuplicatePath` | error | `Agent "{name}" lists {path} more than once.` | Approved |
| `configFileMissing` | error | `Agent "{name}" lists {path}, but that file does not exist in this commit. Update counterfact.yml to match the agent's files.` | Approved |
| `idTokenPermission` | error | `Counterfact could not sign in because the workflow cannot request a GitHub identity token. Add id-token: write under permissions in the workflow file.` | Proposed (replaces `tokenEmpty`) |
| `notConnected` | comment, issue, job summary | `[Connect this repository to a Counterfact account]({connectUrl}) to start checks.` | Proposed |
| `notConnectedNotice` | notice | `Connect this repository to a Counterfact account to start checks: {connectUrl}` | Proposed |
| `signInUnavailable` | warning | `Counterfact could not sign in, so nothing was checked: {message}` | Proposed |
| `prNumberInvalid` | error | `The pull-request input must be a pull request number, such as 42.` | Approved |
| `cliInputError` | error, comment | `Counterfact could not check {agentName}: {cliMessage}` | Approved; also shown under the agent heading in a pull request comment (approved 2026-12-23, Claude, under the December 18, 2026 wording delegation) |
| `commentPermission` | error | `Counterfact could not post its comment because the workflow's token lacks permission. Add pull-requests: write under permissions in the workflow file.` | Approved |
| `issuePermission` | error | `Counterfact could not update its issue because the workflow's token lacks permission. Add issues: write under permissions in the workflow file.` | Approved |
| `failOnNew` | error | `This pull request adds {n} new Counterfact finding, and fail-on-new is true.` / `… adds {n} new Counterfact findings, …` | Approved |
| `unavailableWarning` | warning | `Counterfact was unavailable, so {agentName} was not checked: {cliMessage}` | Approved |
| `resultUnreadable` | warning | `Counterfact analyzed {agentName}, but the Action could not read the result ({field}), so it is not reported here. The job log links to the full results.` | Approved 2026-12-23 (Claude, under the December 18, 2026 wording delegation) |
| `outOfRunsWarning` | warning | `Counterfact did not check {agentName}: {cliMessage}` | Approved template; changed default reason is approved below |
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

## Task 11 metadata and README

The tables identify each approved item in the exact snapshots below. Batch 2's final text and Lead's decisions apply; R8 includes the approved first-check run sentence, and R22 includes the approved MIT sentence. The README snapshot includes the December 21 changes approved below. The optional GitHub CLI setup step is omitted.

The December 26 setup reporting additions match the setup brief. Their user-visible text is **Proposed; awaiting Arya's explicit approval** and is not covered by the earlier approvals. The curl command sends the repository name and GitHub login from the developer's machine.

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
| A10 | Workflow cron comment: 10:23 UTC, 2:23 AM Pacific in winter, 3:23 AM in summer | Approved |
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
| R11 | Issue updates | Proposed |
| R12 | Command alone on the first line and request permissions | Approved |
| R13 | Changed agents, drafts, closed pull requests, forks, and new requests | Proposed |
| R14 | Gate and concurrency behavior | Approved |
| R15 | Recorded comparison and finding text | Approved |
| R16 | Input table (A3 to A5) | Approved |
| R17 | Output table (A6 to A8) | Approved |
| R18 | Workflow token permissions | Proposed |
| R19 | Errors and fail-on-new | Approved |
| R20 | Service failures, timeouts, and out-of-runs outcomes (two paragraphs) | Proposed |
| R21 | Development commands and fixture-only tests | Approved |
| R22 | MIT license sentence (F3) | Approved |
| R23 | Setup reporting: `First, run:` and the exact curl command in the README snapshot below | Proposed; awaiting Arya's explicit approval |
| R24 | Setup reporting: `pull_request` trigger, with `opened` and `reopened` types and the two setup file paths, in the workflow snapshot below | Proposed; awaiting Arya's explicit approval |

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
    description: "The request kind: daily, pull_request, or skip. An invalid request, such as a pull-request input that is not a number, fails the gate step with an error instead."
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
    - if: inputs.mode != 'gate' && steps.gate.outputs.kind == 'daily' && env.CF_ACTION_RESULTS_CACHE != 'false'
      uses: actions/cache/restore@caa296126883cff596d87d8935842f9db880ef25 # v5.1.0
      continue-on-error: true
      with:
        path: ${{ runner.temp }}/counterfact-results
        key: counterfact-results-v1-${{ runner.os }}-${{ github.repository_id }}-${{ github.run_id }}-${{ github.run_attempt }}
        restore-keys: counterfact-results-v1-${{ runner.os }}-${{ github.repository_id }}-
    - if: inputs.mode != 'gate'
      shell: bash
      env:
        CF_ACTION_TARGET: ${{ steps.gate.outputs.target }}
        CF_ACTION_TOKEN: ${{ inputs.token }}
        CF_ACTION_FAIL_ON_NEW: ${{ inputs.fail-on-new }}
        CF_ACTION_GITHUB_TOKEN: ${{ github.token }}
      run: node "$GITHUB_ACTION_PATH/src/main.mjs"
    - if: always() && inputs.mode != 'gate' && steps.gate.outputs.kind == 'daily' && env.CF_ACTION_RESULTS_CACHE != 'false'
      uses: actions/cache/save@caa296126883cff596d87d8935842f9db880ef25 # v5.1.0
      continue-on-error: true
      with:
        path: ${{ runner.temp }}/counterfact-results
        key: counterfact-results-v1-${{ runner.os }}-${{ github.repository_id }}-${{ github.run_id }}-${{ github.run_attempt }}
    - if: always() && inputs.mode != 'gate' && env.CF_ACTION_RUNNING_COMMENT != 'false'
      shell: bash
      env:
        CF_ACTION_GITHUB_TOKEN: ${{ github.token }}
      run: node "$GITHUB_ACTION_PATH/src/finish.mjs"
```

### README.md

# Counterfact

Check an agent's prompt, tools, and configuration once a day and on request in pull requests.

Counterfact keeps the default branch's latest findings in one issue titled **Counterfact: agent check**. When someone requests a check on a pull request, Counterfact reports new and fixed findings in one comment, with explanations in collapsed sections. Each finding shows the Counterfact console's title and priority label (High, Medium, or Low). When available, it also says what happens if it is left. Allowance notices use the server's explanation and reset sentence.

## Setup

### Before you start

GitHub refuses a push that adds or changes a file under `.github/workflows` unless the token pushing it has the `workflow` scope. Run `gh auth status` before you start. If its token scopes do not include `workflow`, run `gh auth refresh -h github.com -s workflow` and approve the request in the browser. A fine-grained token needs the Workflows permission set to read and write. Pushing over SSH needs neither.

GitHub Actions must be allowed to run in the repository. If the repository or its organization allows only selected actions, add `counterfact-labs/counterfact-action@*` to the allowed actions under Settings, Actions, General.

A coding agent can do the setup. Ask it to check the `workflow` scope first and to give you the refresh command if the scope is missing, then to follow this section and open a pull request with the two files.

Codex's default workspace-write sandbox makes `.git` read-only, so allow write access to `.git` before asking Codex to create the setup branch.

First, run this command. It tells Counterfact that setup has started, so we can help if it doesn't finish. It sends the repository name and your GitHub username.

```sh
curl -fsS --connect-timeout 5 --max-time 10 -X POST https://app.counterfactlabs.com/api/ci/setup-started \
  -d "repository=$(gh repo view --json nameWithOwner -q .nameWithOwner)" \
  -d "github_user=$(gh api user -q .login)" || true
```

Add `counterfact.yml` at the repository root:

```yaml
version: 1
agents:
  - name: Counterfact skill
    files:
      - path: skills/counterfact/SKILL.md
        role: prompt
```

Give each agent a different name. Each agent can list files and folders, relative to the repository root. A file needs one of the roles `prompt`, `tools`, `model-calling code`, `config`, or `other`; a folder needs none. Counterfact analyzes the files in a folder that belong to the agent and lists any it left out. An agent can list 1 to 200 files and folders. Counterfact matches recorded checks by agent name, so a renamed agent starts without a recorded check. Glob patterns are not supported.

Folder entries expand to at most 200 files per agent, including any named files. Expansion skips symbolic links, `.git`, and `node_modules`. A pull request selects an agent when it changes a named file or any path inside a listed folder. Adding or changing an agent's entry in the root `counterfact.yml` also selects that agent. Formatting and comment changes alone do not select agents. If the base configuration cannot be read or compared, Counterfact checks every configured agent, which can use extra runs. Set `CF_CI_FILE_PICKING=0` to restore file entries with the previous limit of 5 files per agent.

Each agent's report includes a collapsed "Files analyzed" list when the CLI supplies it. The list also names files that were not analyzed and says why: too large, contains a secret, not part of this agent, over the size budget, or unavailable. Older CLI results without these lists add no file block. If no files remain, the report says that the agent has no files to check, and the job succeeds. When a report reaches GitHub's size limit, Counterfact drops file lists before finding explanations.

The workflow signs in to Counterfact with its GitHub identity token, so it needs no secret. The `id-token: write` permission below allows that. It also needs no Counterfact account: a repository that is not connected to one uses Free runs shared by its GitHub owner, 3 a month and at most 1 a day. A repository's first check does not count toward the daily limit, so a requested pull request check can run the same day; it still uses one of the 3 monthly runs. The daily check, requested pull request checks, and the owner's other unconnected repositories all use the same Free runs.

Add `.github/workflows/counterfact.yml`:

```yaml
name: Counterfact
run-name: Counterfact ${{ github.event_name }} ${{ github.event.issue.number || inputs.pull-request || 'daily' }} ${{ github.event.comment.id || inputs.capacity-request || 'manual' }}
on:
  pull_request:
    types: [opened, reopened]
    paths:
      - counterfact.yml
      - .github/workflows/counterfact.yml
  schedule:
    - cron: "23 10 * * *"   # once a day at 10:23 UTC (2:23 AM Pacific in winter, 3:23 AM in summer)
  issue_comment:
    types: [created]
  workflow_dispatch:
    inputs:
      pull-request:
        description: Pull request number to check. Leave empty to check the default branch.
        required: false
      not-before:
        description: Automatic capacity retry time. Leave empty when starting a check by hand.
        required: false
      capacity-attempt:
        description: Automatic capacity retry count. Leave empty when starting a check by hand.
        required: false
      capacity-request:
        description: Automatic capacity request identity. Leave empty when starting a check by hand.
        required: false
permissions:
  contents: read
  issues: write
  pull-requests: write
  id-token: write
jobs:
  gate:
    permissions:
      contents: read
      actions: read
      issues: write
      pull-requests: write
      id-token: write
    if: github.event_name != 'issue_comment' || contains(github.event.comment.body, '/counterfact')
    runs-on: ubuntu-latest
    timeout-minutes: 360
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
    permissions:
      contents: read
      actions: write
      issues: write
      pull-requests: write
      id-token: write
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

Open a pull request with the two files. The setup run validates counterfact.yml and every listed path, then posts one comment with the result. Fix any reported problem before merging. After merge, the daily schedule starts the first check of each agent. If it does not start by itself, run `gh workflow run counterfact.yml`, leaving the pull request number empty. When the Free runs are used up, the check posts a "Choose a plan" link; sign in there to move the repository to your own account and plan. If the check instead posts a link to connect the repository to an account, open it and sign in, then start the workflow again. If the check finds problems, it opens the issue. With the GitHub identity token, that first check uses one run.

Questions or problems during setup: ask in [GitHub Discussions](https://github.com/counterfact-labs/counterfact-action/discussions).

A repository that already saves a Counterfact CI token as the secret `COUNTERFACT_TOKEN` can keep passing it as the `token` input under `with:`, and the Action then uses the token instead.

Keep both jobs, and do not add a checkout step. The gate job accepts or rejects the request before the check job enters its concurrency group. Gate mode needs no Counterfact token, checks out no files, and uses no run. The check job sets up Node 22, checks the request again, and checks out the accepted commit itself. Do not use `pull_request_target`.

On a setup pull request, the gate reads counterfact.yml and its listed paths at the pull request's commit through GitHub. It validates setup without starting an analysis and fails the run if setup is invalid. The setup report logs whether Counterfact accepted it. If it was not sent or not accepted, the log gives the reason.

## Daily checks

The workflow starts at 10:23 UTC each day and asks Counterfact to check every agent in `counterfact.yml` on the default branch. Counterfact first compares each agent's files with its last recorded check, and an agent whose files have not changed uses no run. With the GitHub identity token, one check uses one run, however many agents it analyzes. With a saved CI token, each analysis uses one run. A check where no agent changed uses no run. When no runs are left, the remaining agents wait for a later daily check.

Temporary GitHub publication failures get three attempts, with waits of one and two seconds. Daily checks retain sanitized recorded results in the repository's Actions cache before publication. An unchanged later run restores those results and repairs a missing or stale issue without starting another analysis. Recovery depends on the cache entry remaining available. If recovery is unavailable and an issue is open, a warning appears only when the issue lacks that agent's recorded findings or shows a different commit. Findings return after the agent's files change and Counterfact checks the agent again. When no issue exists or the issue is closed, the Action writes a log line because it cannot tell a clean recorded check from lost findings. Other workflows in this repository can read cached findings. Saving a new recorded check removes the superseded entry for that agent and branch, and the cache retains at most 200 entries. The job summary also keeps the findings if publication fails.

The issue lists the latest recorded findings for each agent, in the order of `counterfact.yml`. When Counterfact is unavailable or no runs are left, the issue keeps the previous findings and adds a line that says why. The line goes away after the next daily check that succeeds. If two daily checks finish out of order, the issue keeps the findings of the check that started later. When a daily check finds nothing, Counterfact opens no issue; if the issue is open, Counterfact updates it to show no findings and closes it. Counterfact reopens an issue it closed this way when new findings or a check failure appear. An issue someone else closed stays closed and receives findings and failure updates, except for the allowance notice described below and the first findings after a capacity-only notice. A clean check leaves it unchanged. A capacity wait can open an issue without findings; dismissing that notice does not hide the first findings. If the issue is deleted, Counterfact creates a new one on the next daily check that finds problems, reports an error, first reports an exhausted allowance for the period, or needs a capacity notice. Removing an agent from `counterfact.yml` removes its section.

When the runs for the month or billing period are used up, Counterfact posts one notice in this issue with the server's explanation and the reset time in Pacific time, when the server supplies it. It opens or reopens the issue for the first refusal in each period, even without findings. Later refusals and outages in the same period keep the notice in place while allowing agent sections to update. A successful daily check clears the notice. Closing the issue silences allowance notices until the next period. If Counterfact opened or reopened the issue only for an allowance notice, the first new findings reopen it. A daily-limit refusal adds a notice to an open issue at most once per Pacific day and opens no issue. Hidden markers in the issue body remember reported periods without extra storage. Old daily markers are removed. If no reset time is available, notices use the Pacific month, or the Pacific day for a daily limit.

## Requested pull request checks

To request a check, someone with admin, maintain, or write access comments `/counterfact` on the pull request, with the command alone on the first line; other lines can follow. Someone with that access can also start the workflow by hand with the pull request number. Counterfact ignores requests from people without write access and does not reply to them.

An accepted `/counterfact` request immediately posts the commit being checked, says the check is running, and links to the workflow run. Counterfact updates that same comment when the check finishes and keeps any earlier findings visible while it runs. Temporary GitHub failures while posting the final comment get three attempts, with waits of one and two seconds. These attempts reuse the completed results. If the second gate rejects the request or the check exits before publishing, cleanup replaces the running message. A failed Node setup, runner termination, a job timeout, or a cancellation that prevents cleanup can leave the running message visible. A GitHub outage or revoked write permission can also prevent the update. Follow the linked workflow run for its final status in those cases.

Counterfact checks agents whose files or configuration entries the pull request changes, including newly added agents. If the base configuration cannot be read or compared, Counterfact checks every configured agent, which can use extra runs. It checks draft pull requests too. It skips closed pull requests and pull requests from forks, and on a fork's pull request it posts a comment saying that forks are not checked yet. A newer accepted request on the same pull request cancels a queued or running check. The workflow run name records each request. After waiting, an automatic retry reads the workflow history and skips the check if a newer request has an accepted check job, even if that check has finished. A newer request whose gate is still pending also stops the older retry. Rejected requests with a skipped check job and daily dispatches do not stop it. Temporary pull request and history lookup failures get up to three attempts. Manually rerunning a PR workflow stops its automatic retry chain to avoid repeating an analysis. It also skips a pull request that closes or changes commit during the wait. A stopped retry replaces its earlier automatic-start promise in the same comment, preserving earlier findings and saying why the retry stopped. This also applies when sign-in, CLI installation, or an unexpected error ends the retry. A request marker keeps an older retry from changing a newer request's reply. Pushing new commits does not start another check.

Requests from people without write access, comments from bots, and rejected commands cannot cancel an accepted check. Daily checks share one concurrency group, so a daily check waits for a running one to finish instead of overlapping or cancelling it. When several daily checks wait, GitHub keeps only the newest. The gate job posts the fork reply without entering the check job's concurrency group.

The comment names the checked commit and compares its findings with the default branch's recorded check. When the default branch has no recorded check, the comment lists every finding. When the default branch changed the agent's files after its recorded check, the comment says that the comparison uses the older check. The comment includes finding titles, paths, and explanations, and it does not link to results in the console.

When some agents finish and another agent's attempt does not, the comment keeps that agent's earlier findings below its latest status. Those findings retain the commit of the earlier check when the comment records it, and stay marked as earlier results until that agent completes another check. Comment `/counterfact` to request another check.

If GitHub cannot verify the default branch comparison after analysis, the comment keeps the completed findings and says that the comparison could not be made. The findings still determine the result of `fail-on-new`.

If a requested check is refused because no runs are left, Counterfact replies once per pull request per period with the reason and reset time. Fully refused requests in that period reuse the existing allowance notice when the running reply finishes, including after new commits. A waiting notice is replaced if its automatic retry reaches an allowance already reported in that period. If some agents were checked, Counterfact updates the same reply with their results, names any refused agents, and keeps the allowance reason and reset sentence. Hidden markers in the comment body preserve that history when a later check updates the reply. When a request checks nothing, because Counterfact was unavailable, the CLI reported an error, or no runs were left, a reply that already shows results keeps them and names the reason above them, followed by "The findings below are from the last check that ran."

To restore the previous refusal behavior, set `CF_ACTION_RUNOUT_ONCE: 'false'` in the check job's `env`. Refusals then use the previous wording, update the existing reply on every request, and open or reopen daily issues only for findings. Remove the setting to enable once-per-period notices again. This setting is not passed to the CLI.

## Inputs and outcomes

| Input | Required | Default | Meaning |
|---|---|---|---|
| `token` | No | | A Counterfact CI token stored as a repository secret. Leave it empty to sign in with the workflow's GitHub identity token. |
| `mode` | No | `check` | Use `gate` to accept or reject the request without checking out files or starting an analysis. Use `check` to start the check. |
| `fail-on-new` | No | `false` | Fail the job when a requested pull request check reports new findings. |

| Output | Meaning |
|---|---|
| `allowed` | Whether the request is allowed to run a check, as `true` or `false`. |
| `kind` | The request kind: `daily`, `pull_request`, or `skip`. An invalid request, such as a `pull-request` input that is not a number, fails the gate step with an error instead. |
| `pull-request` | The accepted pull request number, or an empty string. |

The Action uses the workflow's own token, `github.token`, which needs `contents: read`, `issues: write`, and `pull-requests: write`. Automatic capacity retries also need `actions: write` on the check job, `actions: read` on the gate job, the `run-name`, and the three capacity retry inputs in the workflow above. Existing workflows keep running without them; when dispatch is denied, the reply explains the missing permission.

The check job fails, with an error that says how to fix the problem, when `counterfact.yml` is missing or invalid, the token is missing or rejected, the pull request number is invalid, the CLI reports an input error, or the workflow cannot write the comment or issue. When the token is rejected or the CLI reports an input error on a requested pull request check, the comment also names the agent that was not checked and gives the error. When `counterfact.yml` is missing or invalid, the issue or comment gives the same error and keeps any earlier findings below it. When a finished CLI result reports an incomplete analysis, the job fails and shows "Analysis incomplete." with the CLI's warnings and any spending-limit reason. Available findings stay visible, and the daily issue opens or reopens after an earlier clean closure. An unchanged daily check keeps an earlier incomplete result even when cached results cannot be recovered. With `fail-on-new: 'true'`, the check job also fails when a requested pull request check reports new findings. The `fail-on-new` setting does not create a required status check on the pull request commit. Daily checks ignore `fail-on-new`, and when the default branch has no recorded check, no finding counts as new.

A check that fails or encounters an error posts its reason in the job summary and in the daily issue or requested check's comment. CLI failures include the CLI's message and up to 2,000 characters of diagnostics, with a sentence describing the cause. Progress lines and diagnostics already in the message are omitted. Existing findings stay visible. Tokens are redacted from all reports.

Set these environment switches to `'false'` in the workflow's `env` to disable individual additions. Remove a setting to enable it again. The switches are not passed to the CLI.

| Environment switch | Behavior when disabled |
|---|---|
| `CF_ACTION_FAILURE_POSTS` | Use the previous failure wording and issue policy, including partial-check comments. New failure-only issues are not opened. The job summary still records failures. |
| `CF_ACTION_RESULTS_CACHE` | Skip cache restore, save, and recovery. Findings remain in the issue and job summary. |
| `CF_ACTION_RUNNING_COMMENT` | Skip the running acknowledgement and its cleanup. Post results when the check finishes. |
| `CF_ACTION_SETUP_VALIDATION` | Skip setup validation and its comment. Setup reporting keeps its existing `CF_SETUP_PR_REPORT: '0'` switch. |
| `CF_ACTION_CONFIG_CHANGES` | Select agents only when their listed files change, and use only file changes to check whether recorded comparisons are out of date. |
| `CF_ACTION_PARTIAL_RESULTS` | Replace unsuccessful agents' earlier findings during partial checks. Existing capacity handling still preserves earlier findings. |

Disabling `CF_ACTION_FAILURE_POSTS`, or setting both `CF_ACTION_RUNOUT_ONCE` and `CF_ACTION_CAPACITY_WAIT` to `'false'`, also restores the previous partial-check output.

Set `CF_ANALYSIS_COMPLETENESS: '0'` in the workflow's `env` to restore the previous completeness behavior. This setting is passed to the CLI, which omits `analysisComplete`. Results without that field, such as those from CLI 0.4.16 and earlier, keep the previous behavior. Remove the setting to enable completeness reporting again.

When Counterfact refuses an analysis before it starts because of capacity, the check waits and starts automatically when a retry succeeds. Sign-in responses with HTTP 429 or 503 and CLI refusals with `run_capacity_used`, `rate_limited`, or the legacy global `free_cap_reached` code share the same waiting policy and job budget. Generic exit-3 service errors, including `unavailable`, `console_unavailable`, and `console_unreachable`, allow another retry to start within five minutes of the agent's first attempt. That window includes earlier attempts and waits, but an attempt already in progress can continue for up to 15 minutes. Service-only attempts and waits can therefore take up to 20 minutes per agent, plus up to 10 seconds to stop a timed-out process. They do not dispatch another workflow: the pinned CLI supplies a null analysis id until results are saved, so null does not prove that no analysis started. If a later attempt reports explicit capacity, its retry timing is honored, while the earlier uncertainty still prevents automatic dispatch. The Action uses server retry timing for capacity waits when available, bounded to 5 seconds through 5 minutes. Otherwise it waits about 15 seconds, doubles the wait up to 2 minutes, and adds jitter. Every capacity wait appears in the job log and step summary. When an analysis finishes but the Action cannot read its result, the Action does not retry, since the analysis used a run. It reports a warning that names the part of the result it could not read, the reply says the same, and the job succeeds. Each analysis attempt stops after 15 minutes, with up to 10 seconds to stop its process after a timeout. The check keeps its 25-minute deadline and reserves the final minute for reporting. Analysis attempts also stop before that reporting margin. Timeouts, a CLI that cannot start, and unreadable output never dispatch another analysis. A structured service failure with an analysis id is also never retried. Failed attempts log their sanitized code and reason, together with redacted stderr. This leaves time to post results before the job's 30-minute timeout.

If capacity is still unavailable when the budget ends, the Action dispatches this same workflow with the same inputs, including the requested pull request number or an empty number for a daily check. The next run waits until its `not-before` timestamp before checkout and before entering check concurrency. The delay is at least 15 minutes; a known capacity reset or Retry-After less than 6 hours away can extend it, up to a maximum delay of 5.5 hours. A reset beyond the current budget skips waiting inside the current check. Each dispatch advances `capacity-attempt`, and a chain stops after 8 dispatches across all dates. The `capacity-request` input preserves the original PR request and commit across retries. Later attempts edit the same pull request comment or daily issue. After any completed or ambiguous analysis, the Action stops automatic dispatches so completed agents are not analyzed again. The remaining capacity notice explains this. Without dispatch permission, a daily check reports its next daily attempt; a PR reply explains how to enable retries and request that PR check again. Workflows with the new permission also need the three capacity dispatch inputs and the request-aware `run-name`; older workflows get a setup explanation.

GitHub's dispatch API has no delayed-start option. The portable workflow above waits on the gate runner, so that delay uses runner minutes. The gate has a separate 360-minute timeout for reset delays; the check retains its 30-minute timeout and 25-minute internal deadline. Queue time reduces the remaining gate wait. For a delay without billable runner time, a repository administrator can create an environment named `counterfact-capacity-retry` with a 15-minute wait timer and no required reviewers, then add this setting to the gate job:

```yaml
environment: ${{ github.event.inputs.not-before && 'counterfact-capacity-retry' || 'counterfact-check' }}
```

Leave `counterfact-check` without protection rules. Environment wait timers depend on the repository's GitHub plan and visibility. The gate still checks the timestamp, so it sleeps only for any remainder after the environment timer or queue delay. A reset delay longer than the environment timer uses runner minutes for that remainder. No external scheduler, extra secret, or environment administration permission is required by the portable workflow.

Set `CF_ACTION_CAPACITY_WAIT: 'false'` in the workflow's `env` so it applies to both jobs to disable capacity waiting. Sign-in then makes one attempt, service failures use the five-minute retry-start window described above, and the Action neither dispatches nor waits for capacity in the gate. This restores retries for spawn failures, missing JSON output, timeouts, and service errors with an analysis id. The legacy `free_cap_reached` refusal fails the job, and analysis can use the full 25-minute deadline. Retry waits end at that deadline, and service failures after it report the time limit. Already queued automatic retries are skipped and their comment promises are replaced. Failed analysis attempts still log their sanitized code and reason. CLI stderr is logged line by line after each attempt exits, including when this switch is off. This switch is independent of `CF_ACTION_RUNOUT_ONCE`; set both to `'false'` to restore the previous allowance and outage output apart from this logging and the comment cleanup described below. Neither setting is passed to the CLI.

A newly accepted pull request check looks up the previous reply before sign-in and replaces an older retry's automatic-start promise, including when capacity waiting is disabled. A 403 response from that lookup or update fails the job before analysis. The Action attempts running-comment cleanup after dependency installation or checkout fails. Node setup failures, runner termination, job timeouts, cancellations that prevent cleanup, and GitHub write failures can leave the earlier message visible. Cleanup errors warn without failing the check. The workflow run records the outcome. No further retry is scheduled by that failed run.

When no runs are left, the Action does not retry. It reports the reason as a warning, including the reset sentence when supplied by the server, and the job succeeds. Unexpected errors in the Action also report a warning and let the job succeed.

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

## Once-per-period allowance notices (December 21)

Status: **Approved 2026-12-21 (Claude, by principle)**. Claude approves this wording under Arya's December 18 delegation. The nightly sentence follows Arya's runout brief, and pull request replies use `This check didn't run: ` followed by the same server sentence. This approval covers the fallbacks, daily-limit notices, previous-findings suffix, workflow warning, presentation changes, README sentences, and off switch below, with the allowance-only reopening fix applied.

The server owns its explanation and reset sentence. The Action lowercases a leading `This` or `The`, removes an older server's trailing `See plans:` URL, and renders the remaining text inert. Without a usable server message, it uses the existing fallback and adds the Pacific reset sentence only when `resetsAt` is known. Release the console's full reset wording before the Action to avoid the older server's shorter date.

With the default setting, an allowance notice takes priority over an outage line, including when different agents have different failures. Keeping that notice avoids new dated outage text on subsequent nights. With `CF_ACTION_RUNOUT_ONCE=false`, mixed failures show both the outage line and the legacy refusal line, in that order.

A fully refused repeat leaves the existing pull request reply alone. A repeat with checked results updates that same reply and retains the allowance reason and reset sentence beside the refused agents. It creates no second reply. The earlier candidate sentence `This agent was not checked.` has been removed.

Runtime wording and presentation (pull request fallbacks use `This check didn't run: ` with the same reason and reset sentence):

| Item | Exact text or change | Status |
|---|---|---|
| Nightly allowance template (`tonightNotChecked`) | `The daily check didn't run: {server message}` | Approved 2026-12-25 (Claude, under the December 18, 2026 wording delegation; was "Tonight's check didn't run", which a run by hand also showed, CI-39) |
| Pull request allowance template (`requestedNotChecked`) | `This check didn't run: {server message}` | Approved 2026-12-21 (Claude, by principle) |
| Current nightly server example | `The daily check didn't run: this account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific.` | Approved 2026-12-21 (Claude, by principle) |
| Current pull request server example | `This check didn't run: this account has used its 3 runs for this month. Runs are available again on January 1 at 12:00 AM Pacific.` | Approved 2026-12-21 (Claude, by principle) |
| Older nightly server example | `The daily check didn't run: this account has used its 3 runs for this month. Runs are available again on Jan 1.` | Approved 2026-12-21 (Claude, by principle) |
| Monthly fallback without reset | `The daily check didn't run: the account has used all its Counterfact runs for this period.` | Approved 2026-12-21 (Claude, by principle) |
| Monthly fallback with reset | `The daily check didn't run: the account has used all its Counterfact runs for this period. Runs are available again on {resetTime} Pacific.` | Approved 2026-12-21 (Claude, by principle) |
| Daily-limit server example | `The daily check on {date} did not run: this account has used today's run, and the Free plan includes 1 run a day. Runs are available again on {resetTime} Pacific.` | Approved 2026-12-21 (Claude, by principle) |
| Daily-limit fallback | `The daily check on {date} did not run: the account has used today's Counterfact run.` followed by `runsResume` when known | Approved 2026-12-21 (Claude, by principle) |
| Older daily-limit fallback | `The daily check on {date} did not run: the account's daily Counterfact limit was reached.` followed by `runsResume` when known | Approved 2026-12-21 (Claude, by principle) |
| Previous findings suffix | ` The findings below are from the last check that ran.` only when prior agent sections exist for default allowance notices | Approved 2026-12-21 (Claude, by principle) |
| Unchecked request above earlier PR results | When a requested check shows no results and the reply already shows results, the reply keeps them and puts above them each reason, one paragraph each: `unavailableWarning`, `resultUnreadable`, `runTimeLimit`, `cliInputError`, or the `requestedNotChecked` allowance sentence, then `The findings below are from the last check that ran.` | Approved 2026-12-24 (Claude, by principle) |
| Requested check with a counterfact.yml problem | `This check didn't run: {configError}` in the PR reply, with the configuration error's first letter lowercased when it starts a word | Approved 2026-12-24 (Claude, by principle) |
| Workflow warning | `Counterfact did not check {agentName}: {reason}` with the lowercase server opening and reset sentence, without `See plans:` | Approved 2026-12-21 (Claude, by principle) |
| Partly checked PR, including repeats | Refused agents retain `### {agentName}` immediately before the allowance sentence whenever another agent is shown, including an agent with an outage | Approved 2026-12-21 (Claude, by principle) |
| Removed candidate repeat text | `This agent was not checked.` | Withdrawn; no longer shipped, no approval claimed |
| Plan links in all refusal notices | Append ` [Choose a plan]({planUrl}).` for a validated https `planUrl` in every mode, or, when the server's message already says "choose a plan", link its last occurrence of those words instead (approved 2026-12-23, Claude, under the December 18, 2026 wording delegation); omit duplicate plain URL text and link each plan URL once per comment | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| Fully refused PR, checked-commit removal | Omit ``Counterfact checked commit `{shortSha}`.``; retained when any agent has results or the switch is off | Approved 2026-12-21 (Claude, by principle) |
| Fully refused PR, heading removal | Omit `### {agentName}` for refused agents; retained whenever another agent is shown or with the switch off | Approved 2026-12-21 (Claude, by principle) |

README sentences and removals:

| Location | Exact sentence or removal | Status |
|---|---|---|
| Introduction | Counterfact keeps the default branch's latest findings in one issue titled **Counterfact: agent check**. | Approved 2026-12-21 (Claude, by principle) |
| Introduction | Removed: opened only when there are findings | Approved 2026-12-21 (Claude, by principle) |
| Introduction | Allowance notices use the server's explanation and reset sentence. | Approved 2026-12-21 (Claude, by principle) |
| Introduction | Removed: The only external link is the link to the plan page, shown when the account has no runs left. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | An issue someone else closed stays closed and keeps being updated, except for the allowance notice described below. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | If the issue is deleted, Counterfact creates a new one on the next daily check that finds problems or first reports an exhausted allowance for the period. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | When the account uses all its runs for a month or billing period, Counterfact posts one notice in this issue with the server's explanation and the reset time in Pacific time, when the server supplies it. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | It opens or reopens the issue for the first refusal in each period, even without findings. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | Later refusals and outages in the same period keep the notice in place while allowing agent sections to update. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | A successful daily check clears the notice. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | Closing the issue silences allowance notices until the next period. If Counterfact opened or reopened the issue only for an allowance notice, the first new findings reopen it. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | A daily-limit refusal adds a notice to an open issue at most once per Pacific day and opens no issue. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | Hidden markers in the issue body remember reported periods without extra storage. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | Old daily markers are removed. | Approved 2026-12-21 (Claude, by principle) |
| Daily issue | If no reset time is available, notices use the Pacific month, or the Pacific day for a daily limit. | Approved 2026-12-21 (Claude, by principle) |
| Pull requests | If a requested check is refused because the account has no runs left, Counterfact replies once per pull request per period with the reason and reset time. | Approved 2026-12-21 (Claude, by principle) |
| Pull requests | Fully refused requests in that period leave the reply alone, including after new commits. | Approved 2026-12-21 (Claude, by principle) |
| Pull requests | If some agents were checked, Counterfact updates the same reply with their results, names any refused agents, and keeps the allowance reason and reset sentence. | Approved 2026-12-21 (Claude, by principle) |
| Pull requests | Hidden markers in the comment body preserve that history when a later check updates the reply. | Approved 2026-12-21 (Claude, by principle) |
| Off switch | To restore the previous refusal behavior, set `CF_ACTION_RUNOUT_ONCE: 'false'` in the check job's `env`. | Approved 2026-12-21 (Claude, by principle) |
| Off switch | Refusals then use the previous wording, update the existing reply on every request, and open or reopen daily issues only for findings. | Approved 2026-12-21 (Claude, by principle) |
| Off switch | Remove the setting to enable once-per-period notices again. | Approved 2026-12-21 (Claude, by principle) |
| Off switch | This setting is not passed to the CLI. | Approved 2026-12-21 (Claude, by principle) |
| Outcomes | It reports the reason as a warning, including the reset sentence when supplied by the server, and the job succeeds. | Approved 2026-12-21 (Claude, by principle) |

## Free runs without an account and refusal plan links (December 21)

Status: **Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation)**. This approval covers the exact strings below and the updated README snapshot above. The plan link applies to default and legacy refusal notices and supersedes the earlier removal from default notices. The connect notice remains available when the server returns `not_connected`.

| ID or location | Exact text | Status |
|---|---|---|
| `planLink` | ` [Choose a plan]({planUrl}).` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R6, Free runs | `It also needs no Counterfact account: a repository that is not connected to one uses Free runs shared by its GitHub owner, 3 a month and at most 1 a day.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R6, shared Free runs | `The daily check, requested pull request checks, and the owner's other unconnected repositories all use the same Free runs.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R8, first check | `Then start the workflow once by hand, leaving the pull request number empty, to record the first check of each agent.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R8, plan link | `When the Free runs are used up, the check posts a "Choose a plan" link; sign in there to move the repository to your own account and plan.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R8, connect fallback | `If the check instead posts a link to connect the repository to an account, open it and sign in, then start the workflow again.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R8, findings | `If the check finds problems, it opens the issue.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R8, first-check run | `With the GitHub identity token, that first check uses one run.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R10, GitHub identity token | `With the GitHub identity token, one check uses one run, however many agents it analyzes.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R10, saved CI token | `With a saved CI token, each analysis uses one run.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R10, unchanged check | `A check where no agent changed uses no run.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R10, remaining agents | `When no runs are left, the remaining agents wait for a later daily check.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R11, previous findings | `When Counterfact is unavailable or no runs are left, the issue keeps the previous findings and adds a line that says why.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| Daily issue, allowance notice | `When the runs for the month or billing period are used up, Counterfact posts one notice in this issue with the server's explanation and the reset time in Pacific time, when the server supplies it.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| Pull requests, refusal reply | `If a requested check is refused because no runs are left, Counterfact replies once per pull request per period with the reason and reset time.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |
| R20, outcomes | `When no runs are left, the Action does not retry.` | Approved 2026-12-21 (Claude, under the December 18, 2026 wording delegation) |

## CI file picking (December 22)

Status: **Approved (Claude, under the December 18, 2026 wording delegation)**. This covers the updated configuration instructions in the README snapshot and the new file count message. Arya approved building the design on December 22, 2026.

| ID | Exact text | Status |
|---|---|---|
| `configExpandedFileCount` | `Agent "{name}" in counterfact.yml expands to more than 200 files. List fewer files or a smaller folder.` | Approved (Claude, under the December 18, 2026 wording delegation) |

The folder expansion, change selection, and off switch instructions in the README snapshot are approved under the same delegation.

The file reporting instructions in the README snapshot and these new strings are **Approved (Claude, under the December 18, 2026 wording delegation)**. Both file list fields are optional. Absent fields render nothing, and an empty omitted list adds no heading. Unknown omission reasons render as "unavailable". Paths use the existing code span escaping.

| ID | Exact text | Status |
|---|---|---|
| `filesAnalyzedSummary` | `<details><summary>Files analyzed ({n})</summary>` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `notAnalyzedHeading` | `Not analyzed:` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `fileTooLarge` | `too large` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `fileSecret` | `contains a secret` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `fileNotPartOfAgent` | `not part of this agent` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `fileOverBudget` | `over the size budget` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `fileUnavailable` | `unavailable` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `noFilesToCheck` | `This agent has no files to check.` | Approved (Claude, under the December 18, 2026 wording delegation) |
| `agentNoFiles` | `{name} has no files to check.` | Approved (Claude, under the December 18, 2026 wording delegation) |

After an agent's findings, both issue and pull request reports use this block. File lists are dropped before finding explanations when a report exceeds GitHub's size limit.

```markdown
<details><summary>Files analyzed (3)</summary>

`prompt.md`
`tools.py`
`config.json`

Not analyzed:

`big.md`: too large
`key.env`: contains a secret

</details>
```


## Automatic capacity waiting, December 26, 2026

Owner-supplied messages, with only the numeric placeholders substituted. The 403 text applies to daily checks:

- Waiting, in the job log and step summary on every wait: "Counterfact is at capacity, so this check is waiting and will start automatically. Next try in <N> seconds."
- Dispatch accepted, in one edited pull request comment or daily issue and in the job log and summary: "Counterfact is still at capacity. A new run of this check will start automatically in <N> minutes."
- Dispatch denied with HTTP 403: "Counterfact is still at capacity. This check will run again automatically with the next daily check. To have it retry sooner, add `actions: write` to the workflow's permissions."

Additional status explanations below are **Proposed, pending Arya approval**:

- Chain cap: "Counterfact is still at capacity. This check has reached its limit of 8 automatic retries. The next daily check will try again automatically."
- Dispatch failed: "Counterfact is still at capacity. GitHub could not start another run. The next daily check will try again automatically."
- Old workflow inputs: "Counterfact is still at capacity. The next daily check will try again automatically. Add the capacity retry inputs from the Counterfact Action README to this workflow to enable earlier retries."
- Invalid retry inputs: "The capacity retry inputs are invalid. Use a not-before timestamp less than 6 hours ahead and a capacity-attempt count from 1 to 8, or leave both empty."

The once-per-period allowance setting does not disable capacity waiting. `CF_ACTION_CAPACITY_WAIT: 'false'` restores the previous five-minute retry policy, one sign-in attempt, and no dispatch or gate wait; apply it to both jobs. With both off switches set to `'false'`, the mixed outage and allowance reply retains its exact output, including #36's approved Discussions sentence. Failure codes, reasons and stderr are logged with token redaction. Buffered stderr is emitted after each attempt exits; this timing change is Proposed, pending Arya approval. The proposed CLI prefix was removed. CLI diagnostics are not posted in PR comments or issues.

PR fallback wording, partial-success notices, the `capacity-request` workflow input description, the existing capacity input descriptions, and the capacity README prose are **Proposed, pending Arya approval**. Exact runtime text is in `src/copy.mjs`; the first three messages above retain their explicit owner approval.

Explicit pre-analysis capacity refusal codes (`run_capacity_used`, `rate_limited`, `free_cap_reached`) and sign-in HTTP 429/503 enter the full capacity chain. Generic exit-3 failures retain the former five-minute local retry policy and existing availability wording. CLI 0.4.16 fills `checkId` from saved results only; null does not prove that no analysis started. Expanding generic failures to automatic dispatch requires an owner decision or a CLI distinction. If a later retry reports explicit capacity, its timing applies immediately, but earlier ambiguity still prevents dispatch. With capacity waiting disabled, classification and the full 25-minute analysis deadline match the previous behavior, including input failure for legacy `free_cap_reached`.

Capacity waiting and dispatch notices keep their own sentences without the Discussions suffix. Actual failure messages retain #36's approved suffix, including timeout, unreadable-result, CLI installation, sign-in and Action errors. This preserves the three owner-supplied capacity messages verbatim.

## Launch-day support (December 26, 2026)

Status: **Approved by the owner, 2026-12-26**. Append this sentence, separated by one space, to failure messages owned by `src/copy.mjs`:

`Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions`

This applies to `runTimeLimit`, `unavailable`, `dailyUnavailable`, `idTokenPermission`, `signInUnavailable`, `cliInputError`, `commentPermission`, `issuePermission`, `unavailableWarning`, `cliUnavailable`, `unexpected`, `commentFailed`, `issueFailed`, `resultUnreadable`, and `resultUnreadableComment`. It appears exactly once per failure message, after the previous-findings sentence in a daily outage notice. Nested timeout and unreadable-output reasons receive it through their outer failure message. Findings, plan-limit notices, and success messages do not receive it. All earlier wording is retained.

In the README's Setup section, immediately after the paragraph ending "With the GitHub identity token, that first check uses one run.", add:

Questions or problems during setup: ask in [GitHub Discussions](https://github.com/counterfact-labs/counterfact-action/discussions).

The request-aware workflow `run-name`, gate `actions: read` permission, and workflow-history explanation are Proposed, pending Arya approval. Workflow titles and check job outcomes replace a mutable comment marker so overlapping gates cannot overwrite request history.


## Capacity retry notices and request identity, December 26, 2026

Status: **Approved December 27, 2026**. These replace the earlier automatic-start promise when a pull request retry stops. Earlier findings stay in the same comment. A hidden original-request marker prevents an older retry from replacing a newer request's reply.

| ID | Text | Status |
|---|---|---|
| `capacityRetryHeadChanged` | `This automatic retry stopped because the pull request changed commits. No further retry is scheduled for this request.` | Approved December 27, 2026 |
| `capacityRetryUnverified` | `This automatic retry stopped because GitHub's workflow history could not be verified. No further retry is scheduled for this request.` | Approved December 27, 2026 |

Temporary GitHub history reads get up to three attempts, with one-second and two-second delays. Permission failures are not retried. A closed pull request uses the previously approved `prClosed` wording. Daily workflow dispatches do not supersede PR retries. Generated dispatch delays are capped at 5.5 hours, leaving 30 minutes before the gate timeout. The request identity uses a run id, never a run number.

Rows R13, R18, and R20 are Proposed because their README behavior or permissions changed. The action.yml snapshot is restored from origin/main; the README workflow snapshot includes its run-name and gate permissions. No new approval of either snapshot is implied by the synchronization test.

## Stopped-retry notices, December 27, 2026

The owner approved additional wording that replaces an automatic-start promise if it says plainly what happened and what happens next, without em dashes. The following messages follow that approval. Other pending capacity wording and policy decisions retain their existing status. R11 is Proposed because its current README paragraph has additional sentences; earlier approvals of quoted R11 sentences above are preserved.

| ID | Text | Status |
|---|---|---|
| `capacityRetryPullUnavailable` | `This automatic retry stopped because GitHub could not load the pull request. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetryDisabled` | `This automatic retry stopped because capacity waiting was disabled. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetrySuperseded` | `A newer request replaced this automatic retry. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetryRerun` | `This automatic retry stopped because the workflow was rerun manually. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetrySignInFailed` | `This automatic retry stopped because Counterfact could not sign in. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetryCliUnavailable` | `This automatic retry stopped because the Counterfact CLI could not be installed. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetryUnexpected` | `This automatic retry stopped because the check encountered an unexpected error. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |
| `capacityRetryInvalidInputs` | `This automatic retry stopped because its retry inputs were invalid. No further retry is scheduled for this request.` | Approved under December 27, 2026 wording decision |

Temporary pull request lookups now use the same three-attempt policy as workflow history reads in both gate modes. Superseded requests and manual reruns have their own reasons. Invalid manual pull request targets, including targets with whitespace, do not stop a waiting retry. Stopping a retry preserves the previous-findings sentence as well as the findings. A retry that reaches an already reported allowance refusal replaces its waiting promise with the existing allowance wording, then resumes ordinary duplicate suppression. Disabling capacity waiting clears queued retry promises and restores deadline-clipped backoff and time-limit warnings for late failures. CLI error output is logged one line at a time, with workflow command delimiters escaped in plain logs.

## Sign-in timeouts and retry comment cleanup, December 27, 2026

Sign-in retains separate 15-second GitHub and 30-second Counterfact request limits. Capacity waiting shortens each request only to the budget remaining when that request starts; the off switch leaves both limits unchanged. Closed-PR retries emit one notice. A newly accepted check replaces an older retry promise before sign-in, using the existing approved `capacityRetrySuperseded` message and preserving prior findings. Equal or newer request markers are left alone.

When a sign-in request times out at the end of the budget after an earlier HTTP 429 or 503, the Action uses that capacity refusal to dispatch another retry. No analysis has started. A timeout without an earlier capacity refusal or before the budget ends still reports a sign-in failure. The comment lookup and cleanup for a newly accepted pull request check also apply when capacity waiting is disabled. A 403 response from that lookup or update fails the job before analysis; the README discloses this behavior under the existing Proposed wording status.

The README now states two limits explicitly: sanitized analysis code/reason logs and buffered, line-by-line CLI stderr remain with capacity waiting disabled; Node setup, dependency installation, or checkout failures can prevent an earlier retry promise from being updated. This added prose remains Proposed under the existing README wording review. The setup-start disclosure from origin/main #37 is preserved in the README and this snapshot. The two expressly approved stopped-retry messages are unchanged.

## Fresh-repository setup fixes and UX audit

Status: **Proposed. Arya approval pending.**

This section records the proposed wording and behavior for setup validation, failure reporting, publication recovery, and running replies. New wording uses plain sentences without em dashes. This section supersedes earlier descriptions that keep CLI diagnostics only in logs, leave daily service or input errors without an issue, or require another analysis before missing daily findings can appear.

| ID or location | Exact text |
|---|---|
| `failureCause(input)` | `The check for {name} did not run because the CLI reported an error.` |
| `failureCause(service)` | `The check for {name} could not finish because the CLI reported a service error.` |
| `actionStopped` | `This check stopped because the Action encountered an error.` |
| `comparisonUnavailable` | `The comparison with the default branch could not be made, so these findings use the recorded baseline and its freshness could not be verified.` |
| `checkRunning` | ``The check for commit `{sha}` is running. This comment will show the results when it finishes. Follow the [workflow run]({url}) for progress.`` |
| `setupValid` | ``Counterfact setup looks right. The first check with this configuration runs after merge. If it does not start by itself, run `gh workflow run counterfact.yml`.`` |
| `setupInvalid` | `Counterfact setup needs a correction. Fix the problem in counterfact.yml, then reopen this pull request to validate setup again.` |
| `setupUnavailable` | `Counterfact could not validate setup because GitHub could not provide the files needed for validation. Run this workflow again to validate setup.` |
| `setupDirectoryLimit` | `GitHub's listing for folder "{path}" reached its 1,000-entry limit. List individual files or smaller folders in counterfact.yml, then reopen this pull request to validate setup again.` |
| `setupReportAccepted` | `Counterfact setup pull request report was sent and accepted.` |
| `setupReportSkipped` | `Counterfact setup pull request report was not sent because {reason}.` |
| `setupReportRejected` | `Counterfact setup pull request report was not accepted because {reason}.` |
| `resultsSaveFailed` | `Counterfact could not retain these results for publication recovery. The findings are in this job summary.` |
| `resultsRestoreFailed` | `Counterfact could not recover the recorded findings. Any findings already in the issue are kept. Findings return after the agent's files change and Counterfact checks the agent again.` |

Reports that never reach the report request use `setupReportSkipped` with one of: `the setup pull request files could not be read`, `setup reporting is disabled`, `id-token: write permission is missing`, `the identity token request failed`, or `the identity token request timed out`. Once the report request starts, failures use `setupReportRejected` with one of: `the service returned HTTP {status}`, `the request timed out`, or `the report request failed`. The log records exactly one outcome per attempted setup report, including when reporting is disabled. It never includes a token or a response body.

A CLI failure report puts the matching `failureCause` sentence before the CLI message and up to 2,000 characters of stderr diagnostics. Progress lines, duplicate diagnostics, and lines already present in the CLI message are omitted. The CLI message retains its capitalization and punctuation. Markdown escaping prevents mentions, links, headings, or hidden markers from being interpreted, and credentials are redacted before diagnostics are cut to the 2,000-character limit. The existing Discussions sentence follows the failure message once. Non-JSON CLI failures retain bounded diagnostics from stdout and stderr, and timeouts, process-start failures, and unreadable completed results retain stderr. Gate summaries and diagnostics redact both raw and Markdown-escaped credentials. Every service error remains visible alongside allowance notices. Input errors fail the job. Service errors keep their existing retry and exit policy and can open a daily issue without findings. Reports preserve earlier findings when no new results are available. Configuration, sign-in, installation, and unexpected errors also reach the job summary and the issue or comment. Early gate errors and comment permission failures also reach the job summary, even when GitHub cannot accept a comment.

For example, the summary and daily issue or requested comment show:

```text
The check for A did not run because the CLI reported an error.

Counterfact couldn't find an agent prompt in this folder. Add the prompt to counterfact.yml and try again.

AGENTS.md: the file is classified as repository guidance [coding-guide]
```

The CLI owns those last two paragraphs. The existing Discussions sentence is appended after them. A comparison lookup error after analysis keeps the completed findings and appends `comparisonUnavailable`; it never says nothing was checked. `failOnNew` still evaluates the returned findings, and its existing error sentence also appears in the results comment and job summary when the setting fails the job.

Daily publication gets three attempts with one-second and two-second waits for temporary GitHub errors. Each attempt rereads the issue before writing. Permission errors are not retried. Sanitized recorded results are retained before publication, then saved by pinned Actions cache steps even when the check step fails. Unchanged runs restore by exact recorded check id, agent name, branch, and commit. Recovery keeps the original checked commit and date, and can create a missing issue or clear stale findings after a clean recorded analysis. It uses no additional analysis. Cache eviction or a cache service failure can prevent recovery; findings remain in the original job summary.

Setup validation works in both gate and check modes. It reads counterfact.yml and each listed path at the setup PR's commit through GitHub, without checkout or analysis. It applies the configuration schema and checks every listed path, including file symlinks, folders, and agents that have no changed files. The shared file existence rule and folder expansion enforce the same 200-file limit as a real check. Temporary GitHub reads and setup comment publication get three attempts. A folder listing that reaches 1,000 entries gets `setupDirectoryLimit` as a configuration correction without retrying or advising another unchanged workflow run. The setup success text says that the first check with this configuration runs after merge, which also applies to configuration changes in an established repository. Claude approved this sentence; Arya approval remains pending. A valid setup gets `setupValid`. An invalid setup gets `setupInvalid` and the exact configuration problem with its existing correction text. A GitHub read failure, including a changed-file lookup failure before validation, gets `setupUnavailable` and fails validation. Reopened setup runs edit the same comment and preserve earlier findings under the validation notice. An accepted `/counterfact` comment request posts `checkRunning` before analysis and edits the same results comment on completion, keeping earlier findings visible while it waits.

README setup changes are recorded verbatim in the current snapshot above: open a pull request with both files, validate before merge, and run `gh workflow run counterfact.yml` if the first check does not start. The setup-started explanation sentence and `|| true` stay unchanged. The curl command adds `--connect-timeout 5 --max-time 10`. The added sandbox sentence is: "Codex's default workspace-write sandbox makes `.git` read-only, so allow write access to `.git` before asking Codex to create the setup branch." The current README snapshot also records the publication retry and cache recovery instructions, setup validation and report logging, running acknowledgements, comparison failure handling, and failure-reporting behavior.


All wording in this section, including the current README changes and use of existing text in new places, is **Proposed. Arya approval pending.** The failure prefixes distinguish these causes:

| ID | Exact text |
|---|---|
| `failureCause(timeout)` | `The check for {name} stopped because the analysis exceeded its 15-minute time limit.` |
| `failureCause(budget)` | `The check for {name} stopped because the Action reached its 25-minute time limit.` |
| `failureCause(spawn)` | `The check for {name} did not run because the CLI could not start.` |
| `failureCause(unreadable)` | `The result of the check for {name} could not be read.` |
| `configStopped` | `This check did not run because counterfact.yml needs a correction.` |
| `runningCommentFailed` | `Counterfact could not post its running comment: {message}. The check is continuing. Results will be in the job summary if the final comment cannot be posted.` |
| `runningStopped` | `This requested check stopped before posting its results. Follow the workflow run for the outcome, then comment /counterfact to request another check.` |
| `runningCleanupFailed` | `Counterfact could not verify its running comment. Follow the workflow run for the outcome.` |
| `setupCommentFailed` | `Counterfact could not post its setup validation comment. Read the validation outcome in the job summary, then run this workflow again to post it.` |

An acknowledgement gets three attempts for transient GitHub failures. Its warning says the check is continuing and does not claim that analysis has finished or was skipped. The second gate and an always-run check cleanup replace only the running reply owned by that workflow run. Earlier findings remain visible. Cleanup lookup or update failures warn with `runningCleanupFailed`, also in the job summary, and do not fail the job or claim results were not posted. A summary write failure after successful cleanup is logged separately and does not claim the comment could not be verified. The README records Node setup failures, termination, timeouts, cancellations that prevent cleanup, and unavailable GitHub writes as cases where the update may not be reachable.

Failure posts reopen an issue carrying the Action's clean-closure marker. An issue a person closed remains closed. A partial failure renders each agent section once. Configuration failures name counterfact.yml instead of blaming the Action. Sign-in and CLI installation failures use their specific existing cause sentences without an Action-error prefix. A newly accepted manual request does not describe itself as a superseded automatic retry.

The README documents independent switches `CF_ACTION_FAILURE_POSTS`, `CF_ACTION_RESULTS_CACHE`, `CF_ACTION_RUNNING_COMMENT`, and `CF_ACTION_SETUP_VALIDATION`. Setting both existing switches `CF_ACTION_RUNOUT_ONCE` and `CF_ACTION_CAPACITY_WAIT` to `'false'` also restores the previous allowance and outage posts exactly. Cache restore and save use matching paths and key prefixes, restore precedes analysis, and save uses `always()`. Recovery entries are pruned on save to the latest per agent and branch, with at most 200 total. Missing entries emit `resultsRestoreFailed` only if an issue is open and either lacks the agent section or shows a checked commit that differs from the recorded baseline. When no issue exists or the issue is closed, `resultsRestoreQuiet` appears only in the log, with no warning or recovery entry in the summary. An accurate issue stays quiet even if cache loading fails. A warning preserves existing findings and says findings return after the agent files change and Counterfact checks the agent again. Shared capacity notices appear once before the individual failures, followed by one previous-findings sentence when earlier sections exist. Findings in Actions cache can be read by other workflows in the repository; this storage behavior needs Arya's review. The cache pin identifies itself as 5.1.0 in its package.json at commit caa296126883cff596d87d8935842f9db880ef25.


## Review fixes for missing results and allowance notices, December 27, 2026

Status: **Proposed. Arya approval pending.** All other pending wording above retains its status.

| ID | Exact text |
|---|---|
| `resultsRestoreQuiet` | `Counterfact could not recover the recorded results. The issue is absent or closed.` |
| `commentFailed` | `Counterfact could not post its comment: {message}` |
| `issueFailed` | `Counterfact could not update its issue for {branch}: {message}` |
| `setupValid` | ``Counterfact setup looks right. The first check with this configuration runs after merge. If it does not start by itself, run `gh workflow run counterfact.yml`.`` |

The `commentFailed` and `issueFailed` entries supersede their earlier approved wording. Both retain the existing Discussions sentence, once. Publication warnings describe the failed write without claiming that analysis ran. `resultsRestoreQuiet` is a plain log line when no issue exists or the issue is closed, including when a person closed it while it listed findings. The Action cannot distinguish a clean recorded check from a lost result in those states, and clean checks do not update them. Open issues with missing or stale sections still get `resultsRestoreFailed` in the warning and summary. An accurate issue stays quiet.

With failure posts enabled, an active allowance notice survives configuration, sign-in, CLI installation, unexpected, and CLI input failures. A following refusal keeps the notice and removes the intervening failure. Earlier findings keep their previous-findings sentence exactly once through these updates and through service outages. An expired notice still clears, and a successful check still clears the visible notice while retaining period history.

The gate uses the same running-comment cleanup entry point as the always-run cleanup. Lookup and update failures, including permission failures, use `runningCleanupFailed` in a warning and summary without changing the job exit code. Final pull request comments get the existing three-attempt GitHub retry policy, rereading request ownership and the existing comment on each attempt. Permission failures are not retried. These retries publish the completed results without another analysis.

The setup-report reason strings live in `copy.mjs` under `setupReportFilesUnavailable`, `setupReportDisabled`, `setupReportPermission`, `setupReportHttp`, `setupReportTimeout`, `setupReportRequestFailed`, `setupReportIdentityFailed`, and `setupReportIdentityTimeout`. Their exact text is listed above. Identity token timeouts say that the report was not sent; report request timeouts say that it was not accepted. The setup validation success sentence says that the first check with this configuration runs after merge. Claude approved this sentence; Arya approval remains pending.

The README snapshot above records the revised recovery warning boundary and final-comment retries. These README changes and the changed runtime messages remain proposed.


## Medium UX audit fixes, December 27, 2026

Status: **Approved** on December 27, 2026, by Claude under the wording standing approval. This approval covers only the strings this section and the next section list, and it does not approve any pending wording elsewhere in this document. The exact new README sentences appear in the synchronized snapshot above.

| ID | Exact text | Status |
|---|---|---|
| `agentAllowance` | `This agent was not checked because no runs were available. Read the allowance notice in this comment, then request another check when runs are available.` | Approved |

Root `counterfact.yml` edits select added or changed agent entries, together with agents selected by file changes. Formatting, comments, agent ordering, and another agent's entry do not select an unchanged agent or make its recorded comparison stale. An unreadable base configuration selects all current agents; unavailable freshness data uses the existing uncertainty notice. `CF_ACTION_CONFIG_CHANGES: 'false'` restores file-only selection and freshness checks.

Partial reruns retain each unsuccessful agent's previous findings under its latest status. The merge reuses `lastCheckNote` and `checkedCommit` verbatim inside that agent's section to identify the earlier results and their original commit. A subsequent successful or empty result replaces them. Current findings alone determine `fail-on-new`. `CF_ACTION_PARTIAL_RESULTS: 'false'` disables the added preservation; existing capacity preservation remains. Disabling failure posts or disabling both allowance and capacity additions also restores previous partial-check output and wording. An earlier last-check note without an agent commit leaves that commit unknown instead of copying a newer comment commit. With failure posts disabled, budget exhaustion uses the existing time-limit sentence once, without an outage prefix.

The five-minute service policy limits retry start times, including earlier attempts and waits. It does not stop an in-flight attempt. Service-only attempts and waits can take up to 20 minutes per agent, with up to 10 additional seconds for timeout cleanup, subject to the shared job deadline. This explanation supersedes earlier references to a five-minute service retry policy in this document. A later explicit capacity refusal still follows its existing capacity timing and shared job budget. No retry runtime or approved capacity message changes.


## Medium review corrections, December 27, 2026

Status: **Approved** on December 27, 2026, by Claude under the wording standing approval. The revised README sentences and two switch rows are recorded verbatim in the synchronized README snapshot above. Existing capacity wording and M5 retry documentation are unchanged.

The existing `staleBaseline` template is displayed when that agent's own default-branch configuration entry changed after its recorded check, as well as when its files changed. It is not displayed for another agent's entry or formatting alone. Exact text:

```text
This comparison uses the findings recorded for `{branch}` at commit `{shortSha}`. The agent's files on `{branch}` changed after that commit, so some findings listed as new or fixed may come from those later changes.
```

The existing time-limit sentence now also appears directly in an agent's partial-result section with failure posts disabled, with its existing Discussions suffix, once:

```text
Counterfact reached this check's 25-minute time limit, so {agentName} was not checked. Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions
```

The previous failure-posts-off service sentence is restored verbatim in partial-result sections:

```text
Counterfact was unavailable; this pull request was not checked. Questions? Ask in GitHub Discussions: https://github.com/counterfact-labs/counterfact-action/discussions
```


## Analysis completeness

Status: **Approved** on December 27, 2026, by Claude under the wording standing approval. This approval covers only the strings this section lists.

| ID | Surface | Exact text | Status |
|---|---|---|---|
| `analysisIncomplete` | Pull request comment, daily issue, and job summary | `Analysis incomplete.` | Approved |
| `analysisSpendingLimit` | Pull request comment, daily issue, job summary, and job error | `Some checks were skipped to keep this analysis within its spending limit.` | Approved |
| Incomplete job error | Job annotation | `{agent}: Analysis incomplete.` | Approved |

For a finished result (`kind: 'ok'`), the incomplete sentence is followed by the CLI's own `warnings`, the spending-limit sentence when `limitReached` is true, and the existing Discussions sentence. When no reason is available, only the incomplete sentence and the Discussions sentence appear. Job errors prefix the same message with the agent's name. An unchanged result whose saved analysis cannot be loaded keeps the retained incomplete issue section in the summary and emits the incomplete job error. CLI failures and allowance notices keep their existing causes, agent names, issue policies, and exit codes.

Behavior: a finished incomplete analysis fails the job and opens the daily issue or reopens one closed as clean. This includes analyses made incomplete by unread files. Incomplete PR comments omit the claim that a no-baseline list includes every finding, and omit fixed findings because unfinished checks cannot establish that they were fixed. Superseded daily results retain the existing issue section, while the current run's summary still shows an incomplete result and its reason. A retained incomplete section also prevents a complete superseded result or an older overlapping result from closing the issue as clean. Unchanged daily results retain an earlier incomplete status even with `CF_ACTION_RESULTS_CACHE: 'false'`, an evicted entry, or a cache read or write failure.

The README snapshot above records these proposed completeness explanations and the `CF_ANALYSIS_COMPLETENESS: '0'` off switch. This switch is passed to the CLI, which omits the completeness field and restores the previous behavior. Cached results also ignore completeness when the switch is off. The currently pinned CLI is 0.4.17. A missing field preserves compatibility; `false` and `null` on finished results mean the analysis cannot be reported as clean.

For `analysisComplete: null`, the Action shows the same incomplete wording.
