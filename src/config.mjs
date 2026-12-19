import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { copy } from './copy.mjs';

/** @typedef {{name: string, files: Array<{path: string, role: string}>}} Agent */
export class ConfigError extends Error {}
// The CLI's proposal schema accepts paths of at most 512 characters.
const MAX_PATH_LENGTH = 512;
const fail = message => { throw new ConfigError(message); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed, where) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(copy.configUnknownKey(key, where));
}
/** @returns {{agents: Agent[]}} */
export function parseConfig(text) {
  let config;
  try { config = YAML.parse(text, { prettyErrors: true, uniqueKeys: true, maxAliasCount: 50 }); }
  catch (error) { fail(copy.configSyntax(error.message.split('\n')[0])); }
  if (!object(config) || config.version !== 1) fail(copy.configVersion);
  keys(config, ['version', 'agents'], 'the top level');
  if (!Array.isArray(config.agents) || !config.agents.length) fail(copy.configAgents);
  const names = new Set();
  const agents = config.agents.map(agent => {
    // The CLI and server trim names, so the Action checks uniqueness on the same trimmed name.
    const name = typeof agent?.name === 'string' && /^[^\p{C}\p{Zl}\p{Zp}]+$/u.test(agent.name) ? agent.name.trim() : '';
    if (!object(agent) || name.length < 1 || name.length > 200) fail(copy.configName);
    keys(agent, ['name', 'files'], `agent "${name}"`);
    if (names.has(name)) fail(copy.configDuplicateName(name));
    names.add(name);
    if (!Array.isArray(agent.files) || agent.files.length < 1 || agent.files.length > 5) fail(copy.configFileCount(name, agent.files?.length ?? 0));
    const paths = new Set();
    const files = agent.files.map(file => {
      const value = file?.path;
      if (!object(file) || typeof value !== 'string' || !value || value.startsWith('/') || /^[a-z]:/i.test(value) || /[\\\p{C}\p{Zl}\p{Zp}]/u.test(value) || value.split('/').includes('..') || path.posix.normalize(value) === '.') fail(copy.configPath(value, name));
      keys(file, ['path', 'role'], `agent "${name}"`);
      const normalized = path.posix.normalize(value);
      if (normalized.length > MAX_PATH_LENGTH) fail(copy.configPathLength(name));
      if (!['prompt', 'tools', 'model-calling code', 'config', 'other'].includes(file.role)) fail(copy.configRole(value, name, file.role));
      if (paths.has(normalized)) fail(copy.configDuplicatePath(name, normalized));
      paths.add(normalized);
      return { path: normalized, role: file.role };
    });
    return { name, files };
  });
  return { agents };
}
export async function loadConfig(workspace, read = readFile) {
  let text;
  try { text = await read(path.join(workspace, 'counterfact.yml'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') fail(copy.configMissing); throw error; }
  return parseConfig(text);
}
export function assertFilesExist(agents, workspace, exists = existsSync) {
  for (const agent of agents) for (const file of agent.files) {
    const fullPath = path.join(workspace, file.path);
    let regular = false;
    try { regular = exists(fullPath) && statSync(fullPath).isFile(); } catch { /* Missing or unreadable file. */ }
    if (!regular) fail(copy.configFileMissing(agent.name, file.path));
  }
}
