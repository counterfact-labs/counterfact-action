import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { copy } from './copy.mjs';

/** @typedef {{name: string, files: Array<{path: string, role?: string, folder?: true}>}} Agent */
export class ConfigError extends Error {}
// The CLI's proposal schema accepts paths of at most 512 characters.
const MAX_PATH_LENGTH = 512;
const fail = (message, cause = undefined) => { throw new ConfigError(message, { cause }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed, where) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(copy.configUnknownKey(key, where));
}
/**
 * @param {(path: string) => {isDirectory: () => boolean}} stat
 * @returns {{agents: Agent[]}}
 */
export function parseConfig(text, workspace = process.cwd(), env = process.env, stat = statSync) {
  const picking = env.CF_CI_FILE_PICKING !== '0';
  let config;
  try { config = YAML.parse(text, { prettyErrors: true, uniqueKeys: true, maxAliasCount: 50 }); }
  // The parser's first line ends with a colon that introduces its code excerpt, which is not shown.
  catch (error) { fail(copy.configSyntax(error.message.split('\n')[0].replace(/[\s:]+$/, '').replace(/[^.!?]$/, '$&.'))); }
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
    if (!Array.isArray(agent.files) || agent.files.length < 1 || agent.files.length > (picking ? 200 : 5)) fail((picking ? copy.configFileCount : copy.configLegacyFileCount)(name, agent.files?.length ?? 0));
    const paths = new Set();
    const files = agent.files.map(file => {
      const value = file?.path;
      if (!object(file) || typeof value !== 'string' || !value || value.startsWith('/') || /^[a-z]:/i.test(value) || /[\\\p{C}\p{Zl}\p{Zp}]/u.test(value) || value.split('/').includes('..') || path.posix.normalize(value) === '.') fail(copy.configPath(value, name));
      keys(file, ['path', 'role'], `agent "${name}"`);
      const normalizedPath = path.posix.normalize(value);
      const normalized = picking ? normalizedPath.replace(/\/$/, '') : normalizedPath;
      // A trailing slash can reduce `./` to the repository root, which is not an agent file or folder.
      if (normalized === '.') fail(copy.configPath(value, name));
      if (normalized.length > MAX_PATH_LENGTH) fail(copy.configPathLength(name));
      let folder = false;
      if (picking) {
        try { folder = stat(path.join(workspace, normalized)).isDirectory(); }
        catch (error) { if (file.role === undefined) fail(copy.configFileMissing(name, normalized), error); }
      }
      if (!folder && !['prompt', 'tools', 'model-calling code', 'config', 'other'].includes(file.role)) fail(copy.configRole(value, name, file.role));
      if (paths.has(normalized)) fail(copy.configDuplicatePath(name, normalized));
      paths.add(normalized);
      return folder ? { path: normalized, folder: true } : { path: normalized, role: file.role };
    });
    return { name, files };
  });
  return { agents };
}
export async function loadConfig(workspace, read = readFile, env = process.env) {
  let text;
  try { text = await read(path.join(workspace, 'counterfact.yml'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') fail(copy.configMissing); throw error; }
  return parseConfig(text, workspace, env);
}
export const isAgentPath = (file, stat) => Boolean(stat && (file.folder ? stat.isDirectory() : stat.isFile()));
export function assertFilesExist(agents, workspace, exists = existsSync, stat = statSync) {
  for (const agent of agents) for (const file of agent.files) {
    const fullPath = path.join(workspace, file.path);
    let regular = false, cause;
    try { regular = exists(fullPath) && isAgentPath(file, stat(fullPath)); } catch (error) { cause = error; }
    if (!regular) fail(copy.configFileMissing(agent.name, file.path), cause);
  }
}
