import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gate } from '../../src/gate.mjs';
import { createFakeGitHub } from './fake-github.mjs';

export async function runGate(t, { fixture = 'comment-request', github = createFakeGitHub(), mode = 'gate', body, payload: eventPayload, eventName, env = {}, fetch, now, sleep } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'cf-gate-mode-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const payload = eventPayload ?? JSON.parse(await readFile(new URL(`../fixtures/events/${fixture}.json`, import.meta.url), 'utf8'));
  if (body !== undefined) payload.comment.body = body;
  const eventPath = join(dir, 'event.json');
  await writeFile(eventPath, JSON.stringify(payload));
  const messages = [];
  const status = await gate({
    env: {
      CF_ACTION_MODE: mode,
      GITHUB_EVENT_NAME: eventName ?? (fixture.startsWith('dispatch') ? 'workflow_dispatch' : fixture.startsWith('comment') ? 'issue_comment' : fixture === 'pull-request' ? 'pull_request' : fixture),
      GITHUB_EVENT_PATH: eventPath, GITHUB_SHA: 'default-sha', GITHUB_OUTPUT: join(dir, 'output'), GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      ...env,
    },
    github, fetch, now, sleep, annotate: (...args) => messages.push(args),
  });
  const output = Object.fromEntries((await readFile(join(dir, 'output'), 'utf8')).trimEnd().split('\n').map(line => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator), line.slice(separator + 1)];
  }));
  let summary = '';
  try { summary = await readFile(env.GITHUB_STEP_SUMMARY ?? join(dir, 'summary'), 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { status, output, messages, github, summary };
}
