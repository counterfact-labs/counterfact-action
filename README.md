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
