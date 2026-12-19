export const RETRY_DELAYS_MS = Object.freeze([15_000, 30_000, 60_000, 120_000]);
export const RETRY_BUDGET_MS = 300_000;
export async function withRetry(attempt, { now, sleep, delays = RETRY_DELAYS_MS, budgetMs = RETRY_BUDGET_MS }) {
  const start = now();
  let outcome = await attempt();
  for (const delay of delays) {
    if (outcome.kind !== 'service' || !outcome.retryable || now() - start + delay > budgetMs) break;
    await sleep(delay);
    outcome = await attempt();
  }
  return outcome;
}
