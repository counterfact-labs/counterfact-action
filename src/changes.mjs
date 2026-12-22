export function changedAgents(agents, changedPaths) {
  const paths = new Set(changedPaths);
  return agents.filter(agent => agent.files.some(file => paths.has(file.path) ||
    (file.folder && changedPaths.some(changed => changed.startsWith(file.path + '/')))));
}
