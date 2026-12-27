export const waitingComment = request => `<!-- counterfact-action -->

<!-- counterfact-action:capacity-request:${request} -->

## Counterfact

<!-- counterfact-action:latest -->
Counterfact is still at capacity. A new run of this check will start automatically in 15 minutes.

The findings below are from the last check that ran.
<!-- /counterfact-action:latest -->

Counterfact checked commit \`abc1234\`.

### A

**Findings**

Earlier findings stay visible.`;
