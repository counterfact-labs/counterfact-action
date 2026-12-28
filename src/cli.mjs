import { stripVTControlCharacters } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn as childSpawn } from 'node:child_process';
import { copy } from './copy.mjs';
import { classifyRefusal } from './refusal.mjs';
import { expandAgentFiles } from './expand.mjs';
// One exact version per Action release, so a new CLI publication reaches no repository until the Action is released.
export const CLI_VERSION = '0.4.18';
export const CLI_PACKAGE = `@counterfact-labs/cli@${CLI_VERSION}`;
// What npm, git, and the CLI need on a runner. Everything else, including every GitHub token, stays out.
const RUNNER_NAMES = new Set([
  'PATH', 'HOME', 'USER', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TMPDIR', 'TEMP', 'TMP',
  'RUNNER_TEMP', 'RUNNER_TOOL_CACHE', 'RUNNER_OS', 'RUNNER_ARCH', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy',
  'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NPM_CONFIG_REGISTRY', 'npm_config_registry', 'NPM_CONFIG_CACHE', 'npm_config_cache',
  'SystemRoot', 'ComSpec', 'PATHEXT', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE',
]);
const SECRET_NAME = /TOKEN|SECRET|PASSWORD|PRIVATE|API_KEY|CREDENTIAL/i;
/** The CLI child gets runner basics, Counterfact settings, and the Counterfact token, never the GitHub token. */
export function cliEnvironment(env) {
  const child = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || SECRET_NAME.test(name) || name.startsWith('CF_ACTION_')) continue;
    if (RUNNER_NAMES.has(name) || name.startsWith('CF_') || name.startsWith('COUNTERFACT_')) child[name] = value;
  }
  if (env.CF_ACTION_TOKEN !== undefined) child.COUNTERFACT_TOKEN = env.CF_ACTION_TOKEN;
  return child;
}
export const SCHEMA_VERSION = 1;
export function cliArgs({ workspace, proposalPath, mode }) {
  return ['analyze', workspace, '--proposal', proposalPath, '--json', ...('baseline' in mode ? ['--baseline', mode.baseline] : ['--record-baseline', mode.recordBaseline])];
}
export async function writeProposal(agent, index, dir, workspace = process.cwd(), expandedFiles = undefined) {
  const file = join(dir, `counterfact-proposal-${index}.json`);
  const files = expandedFiles ?? await expandAgentFiles(agent, workspace);
  await writeFile(file, JSON.stringify({ agentName: agent.name, files }), { mode: 0o600 });
  return file;
}
/** @returns {Promise<{exitCode: number | null, stdout: string, stderr: string, timedOut: boolean, spawnError?: string}>} */
export function runCli({ command, args, env, cwd, timeoutMs = 900_000, killGraceMs = 10_000, spawn = childSpawn }) {
  return new Promise(resolve => {
    let stdout = '', stderr = '', timedOut = false, killTimer, timer, closed = false, closedCode = null;
    const finish = (exitCode, error = undefined) => {
      closed = true; closedCode = exitCode; clearTimeout(timer);
      // A launcher can exit while its analysis child ignores SIGTERM.
      if (timedOut && killTimer) return;
      resolve({ exitCode, stdout, stderr, timedOut, spawnError: error?.code ?? error?.name });
    };
    let child;
    try {
      child = spawn(command[0], [...command.slice(1), ...args], { cwd, env: { ...env, CI: 'true' }, stdio: ['ignore', 'pipe', 'pipe'], shell: false, detached: process.platform !== 'win32' });
    } catch (error) { finish(null, error); return; }
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr?.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-64_000); });
    child.once('error', error => finish(null, error));
    child.once('close', code => finish(code));
    const terminate = signal => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch { /* eslint-disable-line no-restricted-syntax -- The process group has already exited. */ }
    };
    timer = setTimeout(() => {
      timedOut = true; terminate('SIGTERM');
      killTimer = setTimeout(() => {
        terminate('SIGKILL'); killTimer = undefined;
        if (closed) finish(closedCode);
      }, killGraceMs);
    }, timeoutMs);
  });
}
export { httpsUrl } from './url.mjs';
import { httpsUrl } from './url.mjs';
const comparisons = ['compared', 'no_baseline', 'recorded', 'superseded', 'unchanged'];
const validFindings = findings => Array.isArray(findings) && findings.every(f => f && typeof f.id === 'string' && typeof f.title === 'string' && (f.file === null || typeof f.file === 'string') && (f.line === null || Number.isInteger(f.line)) && (f.explanation === null || typeof f.explanation === 'string') && (f.severity == null || typeof f.severity === 'string') && (f.headline === undefined || typeof f.headline === 'string') && (f.ifLeft === undefined || typeof f.ifLeft === 'string'));
// The result is the last stdout line that is a JSON object of this schema, so a human line printed after it cannot hide it.
function resultLine(stdout) {
  const lines = stdout.split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index].trim();
    if (!line.startsWith('{')) continue;
    try {
      const value = JSON.parse(line);
      if (value && typeof value === 'object' && !Array.isArray(value) && value.schemaVersion === SCHEMA_VERSION) return value;
    } catch { /* eslint-disable-line no-restricted-syntax -- A human line that starts with a brace is not the result. */ }
  }
  return null;
}
export function failureDiagnostics(text, message = '', redact = value => value) {
  const clean = value => stripVTControlCharacters(value).trim();
  message = typeof message === 'string' ? message : '';
  const messages = new Set(message.split(/\r\n|\r|\n/).map(clean));
  const seen = new Set();
  return redact(text.split(/\r\n|\r|\n/).map(clean).filter(line => {
    if (!line || /^(?:[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s*)?(?:(?:Preparing the analysis|Analyzing the agent|Saving the results)\.\s+)?(?:Elapsed\b|Estimated finish\b)/i.test(line) || messages.has(line) || message.includes(line) || seen.has(line)) return false;
    seen.add(line); return true;
  }).join('\n')).slice(0, 2000);
}
export function classify({ exitCode, stdout, stderr = '', timedOut = false, spawnError = undefined }, { capacityWaiting = true, redact = value => value } = {}) {
  const diagnostic = failureDiagnostics(stderr, resultLine(stdout)?.error?.message ?? '', redact);
  const diagnostics = diagnostic ? { diagnostics: diagnostic } : {};
  const service = (error = {}) => {
    // CLI 0.4.16 exposes this duration in error.message and human stderr, not as a field.
    const match = `${error.message ?? ''}\n${stderr}\n${stdout}`.match(/Try again in about (\d+) (second|minute|hour|day)s?\./i);
    const seconds = typeof error.retryAfterSeconds === 'number' && Number.isFinite(error.retryAfterSeconds) && error.retryAfterSeconds >= 0
      ? error.retryAfterSeconds : match ? Number(match[1]) * ({ second: 1, minute: 60, hour: 3600, day: 86400 }[match[2].toLowerCase()]) : undefined;
    const resetsAt = typeof error.resetsAt === 'string' && Number.isFinite(Date.parse(error.resetsAt)) ? error.resetsAt : undefined;
    return { kind: 'service', cause: 'service', message: error.message ?? copy.unreadableOutput, retryable: true,
      ...(['run_capacity_used', 'rate_limited', 'free_cap_reached'].includes(error.code) ? {} : { capacity: false }),
      ...(typeof error.code === 'string' ? { code: error.code } : {}),
      ...(seconds === undefined ? {} : { retryAfterSeconds: seconds }), ...(resetsAt ? { resetsAt } : {}),
    };
  };
  // A finished result that fails validation names the failing part, so the job log can say what to report.
  const unreadable = (retryable = !capacityWaiting, field = undefined) => ({ kind: 'service', cause: 'unreadable', message: copy.unreadableOutput, retryable, ...diagnostics, ...(field ? { unreadableField: field } : {}) });
  if (timedOut) return { kind: 'service', cause: 'timeout', code: 'timed_out', message: copy.timedOut, retryable: !capacityWaiting, ...diagnostics };
  if (spawnError) return { kind: 'service', cause: 'spawn', code: spawnError, message: copy.unreadableOutput, retryable: !capacityWaiting, ...diagnostics };
  const json = resultLine(stdout);
  if (!json) {
    const text = failureDiagnostics([stdout, stderr].join('\n'), '', redact);
    return { ...unreadable(), ...(text ? { diagnostics: text } : {}) };
  }
  const error = json.error;
  if (error?.class === 'out_of_runs' || exitCode === 4) return classifyRefusal({ ...error, planUrl: httpsUrl(error?.planUrl) });
  if (exitCode === 0 && json.status === 'done' && error === null) {
    if (json.analysisComplete !== undefined && json.analysisComplete !== null && typeof json.analysisComplete !== 'boolean') return unreadable(false, 'analysisComplete');
    if (json.analysisComplete !== undefined && json.warnings !== undefined && (!Array.isArray(json.warnings) || !json.warnings.every(warning => typeof warning === 'string'))) return unreadable(false, 'warnings');
    const completeness = json.analysisComplete === undefined ? {} : { analysisComplete: json.analysisComplete,
      ...(json.warnings === undefined ? {} : { warnings: json.warnings }), ...(json.limitReached === true ? { limitReached: true } : {}) };
    if (!json.ci) return unreadable(false, 'ci');
    if (!comparisons.includes(json.ci.comparison)) return unreadable(false, 'ci.comparison');
    if (!validFindings(json.findings)) return unreadable(false, 'findings');
    if (json.analyzedFiles !== undefined && (!Array.isArray(json.analyzedFiles) || !json.analyzedFiles.every(file => typeof file === 'string'))) return unreadable(false, 'analyzedFiles');
    if (json.omittedFiles !== undefined && (!Array.isArray(json.omittedFiles) || !json.omittedFiles.every(file => file && typeof file.path === 'string' && typeof file.reason === 'string'))) return unreadable(false, 'omittedFiles');
    const compared = json.ci.comparison === 'compared';
    if (compared && !Array.isArray(json.newFindingIds)) return unreadable(false, 'newFindingIds');
    if (compared && !validFindings(json.fixedFindings)) return unreadable(false, 'fixedFindings');
    return { kind: 'ok', result: { comparison: json.ci.comparison, findings: json.findings, newFindings: compared ? json.findings.filter(f => json.newFindingIds.includes(f.id)) : [], fixedFindings: compared ? json.fixedFindings : [], baseline: json.ci.baseline ?? null,
      ...completeness,
      ...(typeof json.checkId === 'string' ? { checkId: json.checkId } : {}),
      ...(json.analyzedFiles === undefined ? {} : { analyzedFiles: json.analyzedFiles }),
      ...(json.omittedFiles === undefined ? {} : { omittedFiles: json.omittedFiles }),
    } };
  }
  if (!capacityWaiting) return error?.class === 'service_error' || exitCode === 3
    ? { kind: 'service', cause: 'service', message: error?.message ?? copy.unreadableOutput, retryable: true, ...diagnostics }
    : { kind: 'input', cause: 'input', message: error?.message ?? copy.unreadableOutput, ...diagnostics };
  // An id proves an analysis started; a null id does not prove that it did not.
  if (error?.class === 'service_error' || exitCode === 3 || error?.code === 'free_cap_reached') return { ...service(error), ...diagnostics, retryable: json.status === 'failed' && !json.checkId };
  return { kind: 'input', cause: 'input', message: error?.message ?? copy.unreadableOutput, ...diagnostics, ...(typeof error?.code === 'string' ? { code: error.code } : {}) };
}
