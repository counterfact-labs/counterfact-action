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
