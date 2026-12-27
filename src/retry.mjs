export const RETRY_DELAYS_MS = Object.freeze([15_000, 30_000, 60_000, 120_000]);
export const REPORTING_MARGIN_MS = 60_000;
export const MAX_CAPACITY_DISPATCHES = 8;
const MAX_HINT_MS = 300_000;

/** HTTP Retry-After can be seconds or an HTTP date. Keep invalid hints out of scheduling. */
export function retryAfterSeconds(value, now = Date.now()) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric >= 0 ? numeric : undefined;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, (date - now) / 1000) : undefined;
}

/** One absolute deadline is shared by sign-in and every agent, including their attempt time. */
export async function withRetry(attempt, { now, sleep, deadline = now() + 25 * 60_000, enabled = true, random = Math.random, onWait = async (_milliseconds) => {} }) {
  const start = now();
  if (!enabled) {
    let outcome = await attempt();
    for (const delay of RETRY_DELAYS_MS) {
      if (outcome.kind !== 'service' || !outcome.retryable || now() - start + delay > 300_000) break;
      await sleep(Math.min(delay, Math.max(0, deadline - now())));
      outcome = await attempt();
    }
    return outcome;
  }
  const retryUntil = deadline - REPORTING_MARGIN_MS;
  let outcome, index = 0, genericIndex = 0, ambiguous = false;
  while (now() < retryUntil) {
    outcome = await attempt();
    if (outcome.kind !== 'service' || !outcome.retryable) break;
    // The pinned CLI cannot distinguish every service outage from capacity.
    // Keep the former local retries for ambiguous failures, without redispatch.
    if (outcome.capacity === false) {
      ambiguous = true;
      const milliseconds = RETRY_DELAYS_MS[genericIndex++];
      if (milliseconds === undefined || now() - start + milliseconds > 300_000 || now() + milliseconds >= retryUntil) break;
      await sleep(milliseconds);
      continue;
    }
    const reset = Date.parse(outcome.resetsAt);
    if (outcome.code === 'run_capacity_used' && reset > retryUntil) break;
    const hint = outcome.retryAfterSeconds;
    const backoff = RETRY_DELAYS_MS[Math.min(index++, RETRY_DELAYS_MS.length - 1)];
    const milliseconds = typeof hint === 'number' && Number.isFinite(hint) && hint >= 0
      ? Math.max(5000, Math.min(MAX_HINT_MS, Math.ceil(hint * 1000)))
      : Math.min(120_000, Math.round(backoff * (0.8 + 0.4 * random()) / 1000) * 1000);
    // Never shorten a server's wait merely to fit another attempt before reporting.
    if (now() + milliseconds >= retryUntil) break;
    await onWait(milliseconds);
    await sleep(milliseconds);
  }
  if (ambiguous && outcome?.kind === 'service') return { ...outcome, dispatchSafe: false };
  return outcome ?? { kind: 'service', retryable: false, budgetExhausted: true, message: '' };
}
