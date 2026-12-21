<!-- counterfact-action:issue -->

Counterfact checks `main` once a day when an agent's files have changed. This issue lists the latest findings for each agent in counterfact.yml.

The daily check on December 18, 2026 did not run: the account has used all its Counterfact runs for this period. Runs are available again on January 1 at 12:00 AM Pacific. The account owner can upgrade on the [plan page](https://app.counterfactlabs.example/plan). The findings below are from the last check that ran.

<!-- counterfact-agent:QQ -->
### A

Counterfact checked commit `abc1234` on December 17, 2026.

**Findings**
- Approval is missing (`skills/counterfact/SKILL.md`, line 7)

<details><summary>Explanation</summary>

The skill deletes files without asking the user first.

</details>

- Two rules conflict (`skills/counterfact/SKILL.md`, line 31)

<details><summary>Explanation</summary>

Line 31 says always ask, and line 40 says never ask.

</details>
<!-- /counterfact-agent -->

<!-- counterfact-agent:Qg -->
### B

Counterfact checked commit `abc1234` on December 17, 2026.

**Findings**
- Approval is missing (`skills/counterfact/SKILL.md`, line 7)

<details><summary>Explanation</summary>

The skill deletes files without asking the user first.

</details>

- Two rules conflict (`skills/counterfact/SKILL.md`, line 31)

<details><summary>Explanation</summary>

Line 31 says always ask, and line 40 says never ask.

</details>
<!-- /counterfact-agent -->