import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { daily } from './helpers/outcomes.mjs';

const checkId = '10000000-0000-4000-8000-000000000001';
test('recorded results survive a new runner directory and restore only the exact check identity', async t => {
  const { createResultStore } = await import('../src/results.mjs');
  const dirs = await Promise.all([1, 2].map(() => mkdtemp(join(tmpdir(), 'cf-results-'))));
  t.after(() => Promise.all(dirs.map(dir => rm(dir, { recursive: true, force: true }))));
  const report = await daily('A'); report.outcome.result.checkId = checkId; report.startedAt = '2026-12-18T20:00:00.000Z';
  await createResultStore({ tempDir: dirs[0] }).save(report, 'main');
  await cp(join(dirs[0], 'counterfact-results'), join(dirs[1], 'counterfact-results'), { recursive: true });
  const store = createResultStore({ tempDir: dirs[1] });
  assert.deepEqual(await store.load(checkId), { ...report, branch: 'main' });
  assert.equal(await store.load('10000000-0000-4000-8000-000000000099'), null);
  assert.equal(await store.load('../private'), null);
});

test('restored data with a different check identity or invalid findings is rejected', async t => {
  const { createResultStore } = await import('../src/results.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'cf-results-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const report = await daily('A'); report.outcome.result.checkId = checkId; report.startedAt = '2026-12-18T20:00:00.000Z';
  let saved = { ...report, branch: 'main' };
  await mkdir(join(dir, 'counterfact-results'));
  const file = join(dir, 'counterfact-results', `${checkId}.json`);
  const store = createResultStore({ tempDir: dir });
  saved.outcome.result.checkId = '10000000-0000-4000-8000-000000000099';
  await writeFile(file, JSON.stringify(saved));
  assert.equal(await store.load(checkId), null);
  saved.outcome.result.checkId = checkId; saved.outcome.result.findings = [{}];
  await writeFile(file, JSON.stringify(saved));
  assert.equal(await store.load(checkId), null);
});

test('saving a new baseline prunes the superseded result and keeps other agents and branches', async t => {
  const { createResultStore } = await import('../src/results.mjs');
  const { readdir } = await import('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(), 'cf-results-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const store = createResultStore({ tempDir: dir });
  const make = async (name, n) => {
    const report = await daily(name); report.startedAt = '2026-12-18T20:00:00.000Z';
    report.outcome.result.checkId = `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`; return report;
  };
  await store.save(await make('A', 1), 'main'); await store.save(await make('B', 2), 'main');
  await store.save(await make('A', 3), 'release'); await store.save(await make('A', 4), 'main');
  assert.equal(await store.load(checkId), null);
  assert.equal((await readdir(join(dir, 'counterfact-results'))).length, 3);
});
