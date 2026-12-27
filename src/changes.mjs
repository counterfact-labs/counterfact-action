import { isDeepStrictEqual } from 'node:util';
import YAML from 'yaml';
import { copy } from './copy.mjs';

function entries(text) {
  const config = YAML.parse(text, { uniqueKeys: true, maxAliasCount: 50 });
  if (config?.version !== 1 || !Array.isArray(config.agents) || !config.agents.length) throw new TypeError(copy.configVersion);
  const result = new Map();
  for (const agent of config.agents) {
    if (typeof agent?.name !== 'string' || !agent.name.trim() || !Array.isArray(agent.files) || !agent.files.length || result.has(agent.name.trim())) throw new TypeError(copy.configAgents);
    result.set(agent.name.trim(), agent);
  }
  return result;
}

export function changedAgents(agents, changedPaths, { baseConfig = undefined, headConfig = undefined, configChanges = true } = {}) {
  const paths = new Set(changedPaths);
  const compareConfig = configChanges && paths.has('counterfact.yml');
  const base = compareConfig && baseConfig !== undefined ? entries(baseConfig) : null;
  const head = compareConfig && headConfig !== undefined ? entries(headConfig) : null;
  return agents.filter(agent => (compareConfig && (!base || !head || !isDeepStrictEqual(base.get(agent.name), head.get(agent.name)))) || agent.files.some(file => paths.has(file.path) ||
    (file.folder && changedPaths.some(changed => changed.startsWith(file.path + '/')))));
}
