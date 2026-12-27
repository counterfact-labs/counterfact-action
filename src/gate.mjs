import { readFile, appendFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { validateCapacityInputs, capacityAttempt } from './dispatch.mjs';
import { acceptCapacityRequest, validCapacityRequest, retryGitHubRead } from './request.mjs';
import { stopCapacityComment } from './comment.mjs';
import { pathToFileURL } from 'node:url';
import { resolveTarget } from './target.mjs';
import { createGitHub } from './github.mjs';
import { copy } from './copy.mjs';
import { annotate as annotation, failureDetail } from './annotate.mjs';
import { run } from './run.mjs';
import { reportSetupPrOpened } from './oidc.mjs';
export async function gate({ env = process.env, github = undefined, annotate = annotation, fetch = globalThis.fetch, now = Date.now, sleep = delay }) {
  let target, retry, code = 0;
  /** @type {string} */
  let stopMessage = copy.capacityRetryUnverified;
  const mode = env.CF_ACTION_MODE ?? 'check';
  async function stopped(message) {
    if (!retry) return;
    annotate('notice', message);
    try { await stopCapacityComment(github, { ...retry, message }); }
    catch (error) {
      annotate('log', failureDetail('capacity_comment', error));
      annotate(error.status === 403 ? 'error' : 'warning', error.status === 403 ? copy.commentPermission : copy.commentFailed(error.message));
      if (error.status === 403) code = 1;
    }
  }
  try {
    if (!['check', 'gate'].includes(mode)) target = { mode: 'invalid', error: copy.modeInvalid };
    else {
      const payload = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
      github ??= createGitHub({ apiUrl: env.GITHUB_API_URL, token: env.CF_ACTION_GITHUB_TOKEN, repo: env.GITHUB_REPOSITORY });
      const capacityWaiting = env.CF_ACTION_CAPACITY_WAIT !== 'false';
      if (env.GITHUB_EVENT_NAME === 'workflow_dispatch' && capacityAttempt(payload.inputs) > 0 && validCapacityRequest(payload.inputs?.['capacity-request'])) {
        const number = payload.inputs?.['pull-request'];
        if (/^[1-9][0-9]{0,9}$/.test(number)) retry = { number: Number(number), request: payload.inputs['capacity-request'] };
      }
      const lookupTarget = async () => {
        stopMessage = copy.capacityRetryPullUnavailable;
        const lookup = () => resolveTarget({ eventName: env.GITHUB_EVENT_NAME, payload, defaultBranch: payload.repository.default_branch, sha: env.GITHUB_SHA }, github);
        const resolved = await (retry ? retryGitHubRead(lookup, sleep) : lookup());
        stopMessage = copy.capacityRetryUnverified;
        return resolved;
      };
      target = await lookupTarget();
      const accepted = target.mode === 'daily' || (target.mode === 'pull_request' && target.skip === null);
      if (accepted && env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
        if (!capacityWaiting && (payload.inputs?.['not-before'] || capacityAttempt(payload.inputs))) { await stopped(copy.capacityRetryDisabled); target = { mode: 'skip' }; }
        else if (capacityWaiting && !validateCapacityInputs(payload.inputs, now())) { await stopped(copy.capacityRetryInvalidInputs); target = { mode: 'invalid', error: copy.capacityInputsInvalid }; }
        else {
          const notBefore = Date.parse(payload.inputs?.['not-before']);
          const originalHead = target.headSha;
          // A repository environment wait timer or queue time may already cover the whole delay.
          while (notBefore > now()) await sleep(Math.min(60_000, notBefore - now()));
          // A delayed request can become closed or change heads while waiting.
          if (Number.isFinite(notBefore)) target = await lookupTarget();
          if (originalHead && target.headSha && originalHead !== target.headSha) { await stopped(copy.capacityRetryHeadChanged); target = { mode: 'skip' }; }
        }
      }
      if (retry && target.mode === 'skip' && target.reason === 'closed') { await stopped(target.notice); target = { ...target, notice: undefined }; }
      if (capacityWaiting && target.mode === 'pull_request' && target.skip === null && capacityAttempt(payload.inputs) > 0) {
        if (retry && retry.request.split(':')[1] !== target.headSha) { await stopped(copy.capacityRetryHeadChanged); target = { mode: 'skip' }; }
        else {
          const acceptance = await acceptCapacityRequest({ github, target, env, request: payload.inputs?.['capacity-request'], sleep });
          if (!acceptance.accepted) {
            await stopped(acceptance.reason === 'superseded' ? copy.capacityRetrySuperseded : acceptance.reason === 'rerun' ? copy.capacityRetryRerun : copy.capacityRetryUnverified);
            target = { mode: 'skip' };
          }
        }
      }
    }
    if (mode === 'gate' && target.setupPrOpened && env.CF_SETUP_PR_REPORT !== '0') await reportSetupPrOpened(env, { fetch });
    if (target.mode === 'invalid') { annotate('error', target.error); code = 1; }
    if (target.notice) annotate('notice', target.notice);
    // Fork replies stay outside check concurrency and use the existing reporting policy.
    if (mode === 'gate' && target.mode === 'pull_request' && target.skip === 'fork') code = await run({ env, target, github, annotate });
  } catch (error) {
    await stopped(stopMessage);
    annotate('log', failureDetail('gate', error));
    annotate('warning', copy.unexpected(error.message)); target = { mode: 'skip' };
  }
  const allowed = target.mode === 'daily' || (target.mode === 'pull_request' && target.skip === null);
  const checkout = mode !== 'gate' && allowed;
  await appendFile(env.GITHUB_OUTPUT, `allowed=${allowed}\nkind=${target.mode}\npull-request=${allowed && target.mode === 'pull_request' ? target.number : ''}\ntarget=${JSON.stringify(target)}\ncheckout=${checkout}\nref=${checkout ? target.sha ?? target.headSha : ''}\n`);
  return code;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await gate({});
