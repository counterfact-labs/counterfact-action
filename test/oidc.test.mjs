import test from 'node:test';
import assert from 'node:assert/strict';
import { requestIdToken, exchangeIdToken, resolveCredential, OidcPermissionError, OidcServiceError, OIDC_AUDIENCE } from '../src/oidc.mjs';

const credential = 'cfc1.' + 'a'.repeat(43);
const oidcEnv = { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://pipelines.example.test/idtoken?api-version=2.0', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request-bearer' };
function fakeFetch(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    const route = routes.find(([match]) => url.startsWith(match));
    if (!route) throw new Error(`unexpected ${url}`);
    const [status, body] = route[1];
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, calls };
}

test('a missing id-token permission is reported as such', async () => {
  await assert.rejects(requestIdToken({}), OidcPermissionError);
  await assert.rejects(requestIdToken({ ACTIONS_ID_TOKEN_REQUEST_URL: 'https://x.example' }), OidcPermissionError);
});

test('the identity token is requested for the Counterfact audience with the runner bearer', async () => {
  const { fetch, calls } = fakeFetch([['https://pipelines.example.test/', [200, { value: 'jwt-value' }]]]);
  assert.equal(await requestIdToken(oidcEnv, { fetch }), 'jwt-value');
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get('audience'), OIDC_AUDIENCE);
  assert.equal(url.searchParams.get('api-version'), '2.0');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer request-bearer');
});

test('the exchange returns a credential or a connect link, and refuses anything else', async () => {
  let { fetch, calls } = fakeFetch([['https://app.counterfactlabs.com/api/cli/ci-oidc', [200, { status: 'connected', token: credential }]]]);
  assert.deepEqual(await exchangeIdToken('jwt', {}, { fetch }), { status: 'connected', token: credential });
  assert.deepEqual(JSON.parse(calls[0].init.body), { token: 'jwt' });
  ({ fetch } = fakeFetch([['https://console.example.test/api/cli/ci-oidc', [200, { status: 'not_connected', connectUrl: 'https://console.example.test/ci/connect?ref=r' }]]]));
  assert.deepEqual(await exchangeIdToken('jwt', { CF_CONSOLE_URL: 'https://console.example.test' }, { fetch }), { status: 'not_connected', connectUrl: 'https://console.example.test/ci/connect?ref=r' });
  for (const [status, body] of [[200, { status: 'not_connected', connectUrl: 'javascript:alert(1)' }], [200, { status: 'connected', token: 'other' }], [401, { error: 'The GitHub Actions token was not accepted.' }], [503, {}]]) {
    ({ fetch } = fakeFetch([['https://app.counterfactlabs.com/', [status, body]]]));
    await assert.rejects(exchangeIdToken('jwt', {}, { fetch }), OidcServiceError);
  }
});

test('a saved secret is used unchanged and GitHub is never asked', async () => {
  const { fetch, calls } = fakeFetch([]);
  assert.deepEqual(await resolveCredential({ ...oidcEnv, CF_ACTION_TOKEN: 'cf_secret' }, { fetch }), { status: 'connected', token: 'cf_secret', source: 'secret' });
  assert.equal(calls.length, 0);
});

test('without a secret the identity token is exchanged', async () => {
  const { fetch } = fakeFetch([['https://pipelines.example.test/', [200, { value: 'jwt' }]], ['https://app.counterfactlabs.com/', [200, { status: 'connected', token: credential }]]]);
  assert.deepEqual(await resolveCredential({ ...oidcEnv, CF_ACTION_TOKEN: '' }, { fetch }), { status: 'connected', token: credential, source: 'oidc' });
});

for (const [status, body, headers, seconds] of [
  [429, { code: 'rate_limited' }, { 'Retry-After': '42' }, 42],
  [503, { code: 'unavailable', retryAfterSeconds: 30 }, {}, 30],
  [503, {}, { 'Retry-After': '5' }, 5],
  [429, 'Cloud Run overloaded', { 'Retry-After': '15' }, 15],
  [503, {}, {}, undefined],
]) test(`sign-in HTTP ${status} carries retry information: ${JSON.stringify(body)}`, async () => {
  const fetch = async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
  await assert.rejects(exchangeIdToken('jwt', {}, { fetch }), error => error.status === status && error.retryable === true && error.retryAfterSeconds === seconds);
});
