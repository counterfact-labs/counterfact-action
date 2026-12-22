import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { expandAgentFiles } from '../src/expand.mjs';
import { ConfigError } from '../src/config.mjs';

async function repository(t, paths) {
  const root = await mkdtemp(join(tmpdir(), 'cf-expand-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const path of paths) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), 'contents');
  }
  return root;
}

test('file entries keep their paths, roles, and proposal order', async t => {
  const root = await repository(t, ['b.py', 'a.md']);
  assert.deepEqual(await expandAgentFiles({ name: 'A', files: [
    { path: 'b.py', role: 'tools' }, { path: 'a.md', role: 'prompt' },
  ] }, root), [{ path: 'b.py', role: 'tools' }, { path: 'a.md', role: 'prompt' }]);
});

test('folder files expand recursively in path order with source folder and role other', async t => {
  const root = await repository(t, ['agents/z.md', 'agents/sub/b.py', 'agents/a.md', 'agents/sub/a.py']);
  const agent = { name: 'A', files: [{ path: 'agents', folder: true }] };
  const expected = [
    { path: 'agents/a.md', role: 'other', source: 'folder' },
    { path: 'agents/sub/a.py', role: 'other', source: 'folder' },
    { path: 'agents/sub/b.py', role: 'other', source: 'folder' },
    { path: 'agents/z.md', role: 'other', source: 'folder' },
  ];
  assert.deepEqual(await expandAgentFiles(agent, root), expected);
  assert.deepEqual(await expandAgentFiles(agent, root), expected);
});

test('explicit entries win over folder entries in either order and overlapping folders do not duplicate files', async t => {
  const root = await repository(t, ['agents/prompt.md', 'agents/sub/tool.py']);
  const explicit = { path: 'agents/prompt.md', role: 'prompt' };
  const folder = { path: 'agents', folder: true };
  const nested = { path: 'agents/sub', folder: true };
  for (const files of [[folder, explicit, nested], [explicit, folder, nested]]) {
    const expanded = await expandAgentFiles({ name: 'A', files }, root);
    assert.equal(expanded.length, 2);
    assert.deepEqual(expanded.find(f => f.path === 'agents/prompt.md'), explicit);
    assert.deepEqual(expanded.find(f => f.path === 'agents/sub/tool.py'), { path: 'agents/sub/tool.py', role: 'other', source: 'folder' });
  }
});

test('expansion skips symbolic links, .git, and node_modules at every depth', async t => {
  const root = await repository(t, ['agents/prompt.md', 'agents/.git/config', 'agents/node_modules/pkg/index.js',
    'agents/sub/.git/config', 'agents/sub/node_modules/pkg/index.js', 'outside/private.md']);
  await symlink(join(root, 'outside'), join(root, 'agents/link-dir'));
  await symlink(join(root, 'outside/private.md'), join(root, 'agents/link-file'));
  await symlink(join(root, 'agents'), join(root, 'agents/cycle'));
  assert.deepEqual(await expandAgentFiles({ name: 'A', files: [{ path: 'agents', folder: true }] }, root), [
    { path: 'agents/prompt.md', role: 'other', source: 'folder' },
  ]);
});

test('a listed folder that is itself a link is skipped', async t => {
  const root = await repository(t, ['outside/private.md']);
  await symlink(join(root, 'outside'), join(root, 'agents'));
  assert.deepEqual(await expandAgentFiles({ name: 'A', files: [{ path: 'agents', folder: true }] }, root), []);
});

test('a folder reached through a symbolic link is skipped', async t => {
  const root = await repository(t, ['outside/sub/private.md']);
  await symlink(join(root, 'outside'), join(root, 'agents'));
  assert.deepEqual(await expandAgentFiles({ name: 'A', files: [{ path: 'agents/sub', folder: true }] }, root), []);
});

test('empty folders expand to no files', async t => {
  const root = await repository(t, []);
  await mkdir(join(root, 'empty'));
  assert.deepEqual(await expandAgentFiles({ name: 'A', files: [{ path: 'empty', folder: true }] }, root), []);
});

test('200 unique expanded files fit but 201 fail with the agent and limit named', async t => {
  const root = await repository(t, Array.from({ length: 200 }, (_, i) => `agents/${i}.md`));
  const agent = { name: 'Fern', files: [{ path: 'agents', folder: true }, { path: 'agents/0.md', role: 'prompt' }] };
  assert.equal((await expandAgentFiles(agent, root)).length, 200);
  await writeFile(join(root, 'agents/extra.md'), 'extra');
  await assert.rejects(expandAgentFiles(agent, root), error => error instanceof ConfigError &&
    error.message === 'Agent "Fern" in counterfact.yml expands to more than 200 files. List fewer files or a smaller folder.');
});

test('named files count toward the expanded limit', async t => {
  const root = await repository(t, ['prompt.md', ...Array.from({ length: 200 }, (_, i) => `agents/${i}.md`)]);
  await assert.rejects(expandAgentFiles({ name: 'A', files: [{ path: 'prompt.md', role: 'prompt' }, { path: 'agents', folder: true }] }, root), /Agent "A".*200 files/);
});
