import * as defaultFs from 'node:fs/promises';
import path from 'node:path';
import { ConfigError } from './config.mjs';
import { copy } from './copy.mjs';

/**
 * @param {import('./config.mjs').Agent} agent
 * @param {Pick<typeof defaultFs, 'lstat' | 'readdir'>} fs
 * @returns {Promise<Array<{path: string, role: string, source?: 'folder'}>>}
 */
export async function expandAgentFiles(agent, workspace, fs = defaultFs) {
  const explicit = new Set(agent.files.filter(file => !file.folder).map(file => file.path));
  const seen = new Set();
  const files = [];
  const add = file => {
    if (seen.has(file.path)) return;
    seen.add(file.path);
    files.push(file);
    if (files.length > 200) throw new ConfigError(copy.configExpandedFileCount(agent.name));
  };
  async function walk(relative, found) {
    const entries = await fs.readdir(path.join(workspace, relative), { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink() || entry.name === '.git' || entry.name === 'node_modules') continue;
      const child = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) await walk(child, found);
      else if (entry.isFile()) found.push(child);
    }
  }
  async function crossesLink(relative) {
    let current = workspace;
    for (const segment of relative.split('/')) {
      current = path.join(current, segment);
      if ((await fs.lstat(current)).isSymbolicLink()) return true;
    }
    return false;
  }
  for (const file of agent.files) {
    if (!file.folder) { add({ path: file.path, role: file.role }); continue; }
    if (file.path.split('/').some(segment => segment === '.git' || segment === 'node_modules')) continue;
    const found = [];
    try {
      if (await crossesLink(file.path)) continue;
      await walk(file.path, found);
    } catch (error) { throw new ConfigError(copy.configFileMissing(agent.name, file.path), { cause: error }); }
    for (const relative of found.sort()) if (!explicit.has(relative)) add({ path: relative, role: 'other', source: 'folder' });
  }
  return files;
}
