import test from 'node:test';import assert from 'node:assert/strict';import { readFileSync,readdirSync } from 'node:fs';import YAML from 'yaml';
test('Action passes inputs only through env, pins actions, and checks out after the gate',()=>{const a=YAML.parse(readFileSync('action.yml','utf8'));assert.equal(a.runs.using,'composite');for(const step of a.runs.steps){if(step.uses)assert.match(step.uses,/@[0-9a-f]{40}$/);if(step.run)assert.doesNotMatch(step.run,/\$\{\{/);}const names=a.runs.steps.map(s=>s.id??s.uses?.split('@')[0]??'run');assert.ok(names.indexOf('gate')<names.indexOf('actions/checkout'));assert.equal(a.runs.steps.find(s=>s.uses?.startsWith('actions/checkout@')).if,"steps.gate.outputs.checkout == 'true'");assert.deepEqual(Object.keys(a.inputs).sort(),['fail-on-new','mode','token']);assert.equal(a.runs.steps.find(s=>s.id==='gate').env.CF_ACTION_GITHUB_TOKEN,'${{ github.token }}');assert.equal(a.runs.steps.find(s=>s.run?.includes('/src/main.mjs')).env.CF_ACTION_TOKEN,'${{ inputs.token }}');assert.match(a.runs.steps.find(s=>s.run?.includes('npm ci')).run,/--ignore-scripts/);assert.equal(a.runs.steps.find(s=>s.uses?.startsWith('actions/checkout@')).with['persist-credentials'],false);});
test('repository contains only Action runtime, tests, development checks, and approval docs',()=>{const allowed=new Set(['src','test','docs','.github','action.yml','README.md','LICENSE','package.json','package-lock.json','.gitignore','jsconfig.json','eslint.config.mjs']);for(const f of readdirSync('.'))if(!['.git','.artifacts','node_modules','.agents','.aws','.codex'].includes(f))assert.ok(allowed.has(f),f);});
test('README and Action metadata follow writing rules',()=>{for(const path of ['README.md','action.yml'])assert.doesNotMatch(readFileSync(path,'utf8'),/\u2014|\u2013|\b(very|really|actually|entirely|simply|just|extremely|highly)\b/i);assert.doesNotMatch(readFileSync('README.md','utf8').replace('https://app.counterfactlabs.com/api/ci/setup-started','').replace('https://github.com/counterfact-labs/counterfact-action/discussions',''),/https?:\/\//);assert.equal(readdirSync('.').filter(f=>/^action\.ya?ml$/.test(f)).length,1);});

test('README setup links to Discussions once after the first-check paragraph', () => {
  const readme = readFileSync('README.md', 'utf8');
  const line = 'Questions or problems during setup: ask in [GitHub Discussions](https://github.com/counterfact-labs/counterfact-action/discussions).';
  assert.equal(readme.split(line).length - 1, 1);
  assert.ok(readme.includes(`With the GitHub identity token, that first check uses one run.\n\n${line}\n`));
  assert.ok(readme.indexOf(line) > readme.indexOf('## Setup'));
  assert.ok(readme.indexOf(line) < readme.indexOf('## Daily checks'));
});

test('gate mode exposes decision outputs and never runs the analysis entry point', () => {
  const action = YAML.parse(readFileSync('action.yml', 'utf8'));
  assert.ok(action.inputs.mode, 'the Action must expose gate mode');
  assert.equal(action.inputs.mode.default, 'check');
  assert.notEqual(action.inputs.token.required, true);
  const gate = action.runs.steps.find(step => step.id === 'gate');
  assert.equal(gate.env.CF_ACTION_MODE, '${{ inputs.mode }}');
  assert.equal(gate.env.CF_ACTION_TOKEN, undefined);
  for (const key of ['allowed', 'kind', 'pull-request']) {
    assert.equal(action.outputs[key].value, '${{ steps.gate.outputs.' + key + ' }}');
  }
  const main = action.runs.steps.find(step => step.run?.includes('/src/main.mjs'));
  assert.equal(main.if, "inputs.mode != 'gate'");
});

test('Action input descriptions use the approved wording and match the README table', () => {
  const action = YAML.parse(readFileSync('action.yml', 'utf8'));
  const readmeLines = readFileSync('README.md', 'utf8').split('\n');
  for (const [id, expected] of Object.entries({
    token: "A Counterfact CI token stored as a repository secret. Leave it empty to sign in with the workflow's GitHub identity token.",
    mode: 'Use gate to accept or reject the request without checking out files or starting an analysis. Use check to start the check.',
    'fail-on-new': 'Fail the job when a requested pull request check reports new findings.',
  })) {
    assert.equal(action.inputs[id].description, expected);
    const row = readmeLines.find(line => line.startsWith('| `' + id + '` |'));
    assert.equal(row.split('|')[4].replaceAll('`', '').trim(), expected);
  }
});

// CI-43: the gate step fails on an invalid request, so no later job can read kind=invalid; the docs list only readable values.
test('the kind output lists only values a later job can read, in action.yml and the README', () => {
  const action = YAML.parse(readFileSync('action.yml', 'utf8'));
  const expected = 'The request kind: daily, pull_request, or skip. An invalid request, such as a pull-request input that is not a number, fails the gate step with an error instead.';
  assert.equal(action.outputs.kind.description, expected);
  const row = readFileSync('README.md', 'utf8').split('\n').find(line => line.startsWith('| `kind` |'));
  assert.equal(row, '| `kind` | The request kind: `daily`, `pull_request`, or `skip`. An invalid request, such as a `pull-request` input that is not a number, fails the gate step with an error instead. |');
});

test('daily recovery restores before analysis and saves afterward even when analysis fails', () => {
  const steps = YAML.parse(readFileSync('action.yml', 'utf8')).runs.steps;
  const restore = steps.find(s => s.uses?.startsWith('actions/cache/restore@'));
  const save = steps.find(s => s.uses?.startsWith('actions/cache/save@'));
  const main = steps.find(s => s.run?.includes('/src/main.mjs'));
  assert.ok(steps.indexOf(restore) < steps.indexOf(main)); assert.ok(steps.indexOf(main) < steps.indexOf(save));
  assert.equal(restore.if, "inputs.mode != 'gate' && steps.gate.outputs.kind == 'daily' && env.CF_ACTION_RESULTS_CACHE != 'false'");
  assert.equal(save.if, 'always() && ' + restore.if);
  assert.equal(save.with.path, '${{ runner.temp }}/counterfact-results'); assert.equal(restore.with.path, save.with.path);
  assert.equal(restore.with.key, save.with.key);
  assert.equal(restore.with['restore-keys'], 'counterfact-results-v1-${{ runner.os }}-${{ github.repository_id }}-');
  assert.ok(save.with.key.startsWith(restore.with['restore-keys']));
  assert.ok(save.with.key.endsWith('${{ github.run_id }}-${{ github.run_attempt }}'));
  assert.equal(restore['continue-on-error'], true); assert.equal(save['continue-on-error'], true);
});

test('check mode always attempts running-comment cleanup after checkout, install, or analysis failures', () => {
  const steps = YAML.parse(readFileSync('action.yml', 'utf8')).runs.steps;
  const cleanup = steps.find(s => s.run?.includes('/src/finish.mjs'));
  assert.ok(cleanup);
  assert.equal(cleanup.if, "always() && inputs.mode != 'gate' && env.CF_ACTION_RUNNING_COMMENT != 'false'");
  assert.ok(steps.indexOf(cleanup) > steps.findIndex(s => s.run?.includes('/src/main.mjs')));
  assert.equal(cleanup.env.CF_ACTION_GITHUB_TOKEN, '${{ github.token }}');
});
