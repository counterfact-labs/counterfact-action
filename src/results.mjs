import { mkdir, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { classify } from './cli.mjs';

const validId = id => typeof id === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);

// Immutable entries use server check ids, and are written only by daily checks.
// Save sanitized data before publishing so a later unchanged run can restore it.
export function createResultStore({ tempDir }) {
  const directory = join(tempDir, 'counterfact-results');
  return {
    async save(report, branch) {
      const id = report.outcome.result.checkId;
      if (!validId(id)) return;
      await mkdir(directory, { recursive: true });
      const file = join(directory, `${id}.json`);
      await writeFile(file, JSON.stringify({ ...report, branch }), { mode: 0o600 });
      const retained = [];
      for (const name of await readdir(directory)) {
        if (!validId(name.replace(/\.json$/, '')) || name === `${id}.json`) continue;
        const path = join(directory, name);
        let previous;
        try { previous = JSON.parse(await readFile(path, 'utf8')); }
        catch (error) { if (error instanceof SyntaxError) { await unlink(path); continue; } throw error; }
        if (previous.name === report.name && previous.branch === branch) await unlink(path);
        else retained.push({ path, startedAt: Date.parse(previous.startedAt) || 0 });
      }
      // Bound storage even after agents or branches are removed from configuration.
      retained.sort((a, b) => b.startedAt - a.startedAt);
      for (const entry of retained.slice(199)) await unlink(entry.path);
    },
    async load(id) {
      if (!validId(id)) return null;
      await mkdir(directory, { recursive: true });
      const file = join(directory, `${id}.json`);
      let text;
      try { text = await readFile(file, 'utf8'); }
      catch (error) { if (error.code === 'ENOENT') return null; throw error; }
      const report = JSON.parse(text);
      const result = report?.outcome?.result;
      if (typeof report.name !== 'string' || typeof report.branch !== 'string' || typeof report.sha !== 'string' || !Number.isFinite(Date.parse(report.startedAt))
        || report.outcome.kind !== 'ok' || result?.comparison !== 'recorded' || result?.checkId !== id) return null;
      const checked = classify({ exitCode: 0, stdout: JSON.stringify({ schemaVersion: 1, status: 'done', error: null, checkId: id, ci: { comparison: 'recorded' }, ...result }) });
      return checked.kind === 'ok' ? report : null;
    },
  };
}
