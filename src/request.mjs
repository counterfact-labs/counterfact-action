// Workflow run titles and job outcomes retain request identity after completion.
// Unlike a shared comment, concurrent gates cannot overwrite this history.
import { setTimeout as delay } from 'node:timers/promises';
const TITLE = /^Counterfact (issue_comment|workflow_dispatch) ([1-9][0-9]*|daily) ([1-9][0-9]*|manual|[1-9][0-9]*:[A-Za-z0-9_-]{1,64})$/;
export const validCapacityRequest = value => typeof value === 'string' && /^[1-9][0-9]{0,19}:[A-Za-z0-9_-]{1,64}$/.test(value);
export const capacityWorkflow = env => env.GITHUB_WORKFLOW_REF?.match(/\/\.github\/workflows\/([^/@]+)@(.+)$/);
export const capacityRunTitle = (run, number) => run?.title?.match(TITLE)?.[2] === String(number);

export async function retryGitHubRead(operation, sleep = delay) {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      const transient = error.status == null || error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
      if (!transient || attempt >= 2) throw error;
      await sleep(1000 * (attempt + 1));
    }
  }
}

export async function acceptCapacityRequest({ github, target, env, request, sleep = delay }) {
  const read = operation => retryGitHubRead(operation, sleep);
  const refuse = reason => ({ accepted: false, reason });
  // GitHub always supplies the run id; local consumers can omit workflow metadata.
  if (!env.GITHUB_RUN_ID) return { accepted: true, reason: null };
  if (!validCapacityRequest(request) || request.split(':')[1] !== target.headSha) return refuse('unverified');
  const workflow = capacityWorkflow(env);
  if (!workflow) return refuse('unverified');
  const origin = await read(() => github.getWorkflowRun(request.split(':')[0]));
  if (!capacityRunTitle(origin, target.number) || !Number.isFinite(Date.parse(origin.createdAt))) return refuse('unverified');
  if (origin.attempt > 1) return refuse('rerun');
  const runs = await read(() => github.listWorkflowRuns(workflow[1], origin.createdAt));
  // Missing origin also covers GitHub's search-result cap and another workflow.
  if (!runs.some(run => run.id === origin.id)) return refuse('unverified');
  for (const run of runs) {
    if (run.number <= origin.number || !['issue_comment', 'workflow_dispatch'].includes(run.event)) continue;
    const dispatchTitle = run.title?.match(/^Counterfact workflow_dispatch (.*) \S+$/);
    if (run.event === 'workflow_dispatch' && dispatchTitle && !/^(?:[1-9][0-9]{0,9}|daily)$/.test(dispatchTitle[1])) continue;
    const title = run.title?.match(TITLE);
    if (!title) return refuse('unverified');
    if (title[2] !== String(target.number)) continue;
    // A rerun may have completed an analysis after this chain dispatched.
    if (run.attempt > 1) return refuse('rerun');
    if (title[3].includes(':')) continue;
    // A check job exists only after the gate accepts. This also remembers edited
    // comments and revoked permissions without reinterpreting their history.
    const jobs = await read(() => github.listWorkflowRunJobs(run.id));
    const checks = jobs.filter(job => job.name === 'check');
    if (!checks.length || checks.some(job => job.conclusion !== 'skipped')) return refuse('superseded');
  }
  return { accepted: true, reason: null };
}
