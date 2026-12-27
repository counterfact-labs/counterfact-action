import { toInertText } from './inert.mjs';
import { codeText } from './render.mjs';

// The array can receive a newly exchanged Counterfact token after sign-in.
export const reportTokens = env => [env.CF_ACTION_TOKEN, env.CF_ACTION_GITHUB_TOKEN, env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, env.GITHUB_TOKEN, env.GH_TOKEN, env.ACTIONS_RUNTIME_TOKEN].filter(Boolean);
export const createRedactor = tokens => value => tokens.flatMap(token => [token, toInertText(token), codeText(token)]).sort((a, b) => b.length - a.length).reduce((text, token) => text.replaceAll(token, '[redacted]'), String(value));
