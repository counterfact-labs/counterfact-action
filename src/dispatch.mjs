import { copy } from './copy.mjs';
import { validCapacityRequest, capacityWorkflow, capacityRunTitle } from './request.mjs';
import { MAX_CAPACITY_DISPATCHES } from './retry.mjs';

export { MAX_CAPACITY_DISPATCHES } from './retry.mjs';
export const MAX_DISPATCH_DELAY_MS = 5.5 * 60 * 60_000;
const MAX_INPUT_DELAY_MS = 6 * 60 * 60_000;
const fallback = (target, reason) => ({ message: copy[`${target.mode === 'pull_request' ? 'capacityPr' : 'capacity'}${reason}`] });
export function capacityAttempt(inputs = {}) {
  inputs ??= {};
  const value = inputs['capacity-attempt'] ?? '';
  return value === '' ? 0 : /^(?:0|[1-9][0-9]*)$/.test(String(value)) && Number(value) <= MAX_CAPACITY_DISPATCHES ? Number(value) : null;
}

/** Dispatch immediately; the next run's gate enforces the absolute not-before time. */
export async function dispatchCapacityRetry({ env, github, target, payload, outcome = { resetsAt: null, retryAfterSeconds: undefined }, now }) {
  const count = capacityAttempt(payload.inputs);
  if (count === null || count >= MAX_CAPACITY_DISPATCHES) return fallback(target, 'ChainLimit');
  const resetDelay = Date.parse(outcome.resetsAt) - now;
  const hintDelay = Number(outcome.retryAfterSeconds) * 1000;
  const milliseconds = Math.min(MAX_DISPATCH_DELAY_MS, Math.max(15 * 60_000, ...[resetDelay, hintDelay].map(value => value > 0 && value < MAX_INPUT_DELAY_MS ? value : 0)));
  const minutes = Math.ceil(milliseconds / 60_000);
  const workflow = capacityWorkflow(env);
  const pr = target.mode === 'pull_request';
  if (!workflow) return fallback(target, 'DispatchUnavailable');
  try {
    if (pr && env.GITHUB_RUN_ID) {
      const current = await github.getWorkflowRun(env.GITHUB_RUN_ID);
      if (!capacityRunTitle(current, target.number)) return fallback(target, 'DispatchInputs');
      if (current.attempt > 1) return { message: copy.capacityPartial(false) };
    }
    const request = pr ? payload.inputs?.['capacity-request'] || (env.GITHUB_RUN_ID ? `${env.GITHUB_RUN_ID}:${target.headSha}` : undefined) : undefined;
    await github.dispatchWorkflow(workflow[1], workflow[2].replace(/^refs\/(?:heads|tags)\//, ''), {
      ...payload.inputs,
      'pull-request': target.mode === 'pull_request' ? String(target.number) : '',
      'not-before': new Date(now + milliseconds).toISOString(),
      'capacity-attempt': String(count + 1),
      ...(request ? { 'capacity-request': request } : {}),
    });
    return { message: copy.capacityRedispatched(minutes), request };
  } catch (error) {
    const reason = error.status === 403 ? 'DispatchDenied' : error.status === 422 ? 'DispatchInputs' : 'DispatchUnavailable';
    return { ...fallback(target, reason), error };
  }
}

/** An old workflow without retry inputs still accepts ordinary manual and daily runs. */
export function validateCapacityInputs(inputs = {}, now) {
  inputs ??= {};
  const count = capacityAttempt(inputs);
  const value = inputs['not-before'] ?? '';
  if (inputs['capacity-request'] && (!validCapacityRequest(inputs['capacity-request']) || count === 0)) return false;
  if (count === null) return false;
  if (value === '') return count === 0;
  const timestamp = typeof value === 'string' ? Date.parse(value) : NaN;
  return count > 0 && Number.isFinite(timestamp) && timestamp - now < MAX_INPUT_DELAY_MS;
}
