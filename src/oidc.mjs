import { httpsUrl } from './cli.mjs';
import { retryAfterSeconds } from './retry.mjs';
import { copy } from './copy.mjs';
// The service accepts GitHub identity tokens minted for this audience only.
export const OIDC_AUDIENCE = 'https://counterfactlabs.com';
export const DEFAULT_SERVICE_URL = 'https://app.counterfactlabs.com';
export class OidcPermissionError extends Error {}
export class OidcServiceError extends Error { name = 'OidcServiceError'; }

const JSON_HEADERS = Object.freeze({ 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'counterfact-action' });
const requestTimeout = (timeoutMs, deadline, now) => Math.max(1, Math.min(timeoutMs, Math.floor(deadline - now())));
function retryMetadata(response, data) {
  return { status: response.status, retryable: [429, 503].includes(response.status), retryAfterSeconds: retryAfterSeconds(response.headers.get('Retry-After')) ?? (typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined) };
}
function consoleUrl(env, path) {
  const base = httpsUrl(env.CF_CONSOLE_URL || DEFAULT_SERVICE_URL) ?? DEFAULT_SERVICE_URL;
  return new URL(path, base).href;
}

/** GitHub exposes the request URL and token only when the workflow grants id-token: write. */
export async function requestIdToken(env, { fetch: request = globalThis.fetch, timeoutMs = 15_000, deadline = Infinity, now = Date.now } = {}) {
  const url = env.ACTIONS_ID_TOKEN_REQUEST_URL, bearer = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !bearer) throw new OidcPermissionError('id-token permission missing');
  const target = new URL(url);
  target.searchParams.set('audience', OIDC_AUDIENCE);
  const response = await request(target.href, { headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json', 'User-Agent': 'counterfact-action' }, signal: AbortSignal.timeout(requestTimeout(timeoutMs, deadline, now)) });
  const data = await response.json().catch(error => {
    if (['AbortError', 'TimeoutError'].includes(error.name)) throw error;
    return {};
  });
  if (!response.ok || typeof data.value !== 'string' || !data.value) throw Object.assign(new OidcServiceError(`GitHub did not issue an identity token (HTTP ${response.status}).`), retryMetadata(response, data));
  return data.value;
}

/** Trades the identity token for a one-job Counterfact credential, or the link that connects this repository. */
export async function exchangeIdToken(idToken, env, { fetch: request = globalThis.fetch, timeoutMs = 30_000, deadline = Infinity, now = Date.now } = {}) {
  const response = await request(consoleUrl(env, '/api/cli/ci-oidc'), {
    method: 'POST', signal: AbortSignal.timeout(requestTimeout(timeoutMs, deadline, now)),
    headers: JSON_HEADERS,
    body: JSON.stringify({ token: idToken }),
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok && data.status === 'connected' && typeof data.token === 'string' && /^cfc1\.[A-Za-z0-9_-]{43}$/.test(data.token)) return { status: 'connected', token: data.token };
  if (response.ok && data.status === 'not_connected') {
    const connectUrl = httpsUrl(data.connectUrl);
    if (connectUrl) return { status: 'not_connected', connectUrl };
  }
  throw Object.assign(new OidcServiceError(typeof data.error === 'string' ? data.error : `Counterfact sign-in failed (HTTP ${response.status}).`), retryMetadata(response, data));
}

/** Reports setup without exchanging credentials or starting a check. Only fixed, credential-free outcome text is returned. */
export async function reportSetupPrOpened(env, { fetch: request = globalThis.fetch, timeoutMs = 15_000 } = {}) {
  let reporting = false;
  try {
    const token = await requestIdToken(env, { fetch: request, timeoutMs });
    reporting = true;
    const response = await request(consoleUrl(env, '/api/ci/setup-pr-opened'), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: JSON_HEADERS,
      body: JSON.stringify({ token }),
    });
    return response.ok ? { accepted: true, sent: true } : { accepted: false, sent: true, reason: copy.setupReportHttp(response.status) };
  } catch (error) {
    return { accepted: false, sent: reporting, reason: error instanceof OidcPermissionError ? copy.setupReportPermission
      : ['AbortError', 'TimeoutError'].includes(error.name) ? reporting ? copy.setupReportTimeout : copy.setupReportIdentityTimeout
      : reporting ? copy.setupReportRequestFailed : copy.setupReportIdentityFailed };
  }
}

/** A saved secret keeps working unchanged; without one, the workflow signs in with GitHub's identity token. */
export async function resolveCredential(env, deps = {}) {
  const secret = env.CF_ACTION_TOKEN?.trim();
  if (secret) return { status: 'connected', token: secret, source: 'secret' };
  const idToken = await requestIdToken(env, deps);
  return { ...await exchangeIdToken(idToken, env, deps), source: 'oidc' };
}
