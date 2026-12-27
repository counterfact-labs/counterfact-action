import { copy } from './copy.mjs';
export class GitHubError extends Error {
  constructor(status, message) { super(message); this.name = 'GitHubError'; this.status = status; }
}
export class GitHubDirectoryLimitError extends GitHubError {
  constructor(path) { super(422, copy.setupDirectoryLimit(path)); this.name = 'GitHubDirectoryLimitError'; }
}
const paths = files => files.flatMap(f => f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]);
export function createGitHub({ apiUrl = 'https://api.github.com', token, repo, fetch: request = globalThis.fetch, timeoutMs = 15_000 }) {
  const base = `${apiUrl.replace(/\/$/, '')}/repos/${repo}`;
  async function api(url, method = 'GET', body = undefined) {
    // Pagination must not send the bearer token to an unrelated origin or repository.
    if (!url.startsWith(`${base}/`) && !url.startsWith(`${base}?`)) throw new GitHubError(0, copy.githubPaginationInvalid);
    const response = await request(url, {
      method, signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'counterfact-action', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new GitHubError(response.status, data.message || response.statusText);
    return { data, next: response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1] };
  }
  async function pages(url, max = 30, select = data => data) {
    const result = [];
    for (let page = 0; url && page < max; page++) {
      const { data, next } = await api(url); result.push(...select(data)); url = next;
    }
    if (url) throw new GitHubError(0, copy.githubPagesIncomplete);
    return result;
  }
  const get = async url => (await api(`${base}${url}`)).data;
  const write = async (url, method, body) => (await api(`${base}${url}`, method, body)).data;
  const workflowRun = run => ({ id: run.id, number: run.run_number, attempt: run.run_attempt, title: run.display_title, event: run.event, createdAt: run.created_at });
  const content = (path, ref) => get(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`);
  const fileStat = data => ({ isDirectory: () => Array.isArray(data), isFile: () => !Array.isArray(data) && data.type === 'file', isSymbolicLink: () => data.type === 'symlink' });
  return {
    async statPath(path, ref, follow = true) {
      let data = await content(path, ref);
      // GitHub returns a file's target for ordinary symlinks. Resolve other in-repository links explicitly.
      for (let depth = 0; follow && data.type === 'symlink' && depth < 10; depth++) {
        const { posix } = await import('node:path');
        path = posix.normalize(posix.join(posix.dirname(path), data.target));
        if (path.startsWith('../') || path.startsWith('/')) throw new GitHubError(404, 'Missing path');
        data = await content(path, ref);
      }
      return fileStat(data);
    },
    async listDirectory(path, ref) {
      const data = await content(path, ref);
      if (!Array.isArray(data)) throw new GitHubError(0, copy.githubPagesIncomplete);
      if (data.length >= 1000) throw new GitHubDirectoryLimitError(path);
      return data.map(entry => ({ name: entry.name, isDirectory: () => entry.type === 'dir', isFile: () => entry.type === 'file', isSymbolicLink: () => entry.type === 'symlink' }));
    },
    async getFileContent(path, ref) {
      const data = await content(path, ref);
      if (data.type !== 'file' || data.encoding !== 'base64' || typeof data.content !== 'string') throw new GitHubError(0, copy.setupUnavailable);
      return Buffer.from(data.content, 'base64').toString('utf8');
    },
    async getWorkflowRun(id) { return workflowRun(await get(`/actions/runs/${encodeURIComponent(id)}`)); },
    async listWorkflowRuns(workflow, since) { return (await pages(`${base}/actions/workflows/${encodeURIComponent(workflow)}/runs?per_page=100&created=${encodeURIComponent('>=' + since)}`, 30, data => data.workflow_runs)).map(workflowRun); },
    async listWorkflowRunJobs(id) { return await pages(`${base}/actions/runs/${encodeURIComponent(id)}/jobs?per_page=100&filter=all`, 30, data => data.jobs); },
    dispatchWorkflow: (workflow, ref, inputs) => write(`/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, 'POST', { ref, inputs }),
    async getPull(number) {
      const p = await get(`/pulls/${number}`);
      return { number: p.number, open: p.state === 'open', draft: p.draft, headSha: p.head.sha, baseSha: p.base.sha, fork: !p.head.repo || p.head.repo.full_name !== p.base.repo.full_name };
    },
    async listPullFiles(number) { return paths(await pages(`${base}/pulls/${number}/files?per_page=100`)); },
    async branchHeadSha(branch) { return (await get(`/commits/${encodeURIComponent(branch)}`)).sha; },
    async compareFiles(before, after) {
      try {
        const data = await get(`/compare/${encodeURIComponent(before)}...${encodeURIComponent(after)}`);
        return { files: paths(data.files ?? []), complete: Array.isArray(data.files) && data.files.length < 300,
          ...(typeof data.merge_base_commit?.sha === 'string' ? { mergeBaseSha: data.merge_base_commit.sha } : {}) };
      } catch (error) { if (error.status === 404) return { files: [], complete: false }; throw error; }
    },
    async permission(login) {
      try {
        const data = await get(`/collaborators/${encodeURIComponent(login)}/permission`);
        const roles = ['admin', 'maintain', 'write', 'triage', 'read', 'none'];
        return roles.includes(data.role_name) ? data.role_name : roles.includes(data.permission) ? data.permission : 'none';
      }
      catch (error) { if (error.status === 404) return 'none'; throw error; }
    },
    async listIssueComments(number) {
      return (await pages(`${base}/issues/${number}/comments?per_page=100`)).map(c => ({ id: c.id, body: c.body ?? '', userType: c.user.type }));
    },
    createIssueComment: (number, body) => write(`/issues/${number}/comments`, 'POST', { body }),
    updateIssueComment: (id, body) => write(`/issues/comments/${id}`, 'PATCH', { body }),
    async listBotIssues() {
      return (await pages(`${base}/issues?creator=github-actions%5Bbot%5D&state=all&sort=created&direction=asc&per_page=100`, 10)).filter(i => !i.pull_request).map(i => ({ number: i.number, title: i.title, body: i.body ?? '', userType: i.user.type, state: i.state }));
    },
    createIssue: (title, body) => write('/issues', 'POST', { title, body }),
    updateIssue: (number, body, state) => write(`/issues/${number}`, 'PATCH', state ? { body, state } : { body }),
  };
}
