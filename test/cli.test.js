import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const expected = JSON.parse(readFileSync(new URL('../examples/spells.json', import.meta.url), 'utf8'));

function run(args, input = '') {
  return spawnSync(process.execPath, ['bin/tuon.js', ...args], { cwd: root, encoding: 'utf8', input });
}

test('CLI reads a UTF-8 file and prints JSON alone', () => {
  const result = run(['examples/spells.tuon']);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), expected);
});

test('CLI accepts stdin by default or with an explicit dash', () => {
  for (const args of [[], ['-']]) {
    const result = run(args, 'x {\n value = "Δ"\n}');
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { x: { value: 'Δ' } });
  }
});

test('CLI diagnostics stay on stderr, without partial JSON', () => {
  const result = run([], 'ok {}\nbad[] {\n id\n ^\n}');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /<stdin>: Line 4, column 2: \^ has no matching previous entry/);
});

test('CLI handles help, bad arguments and missing files', () => {
  assert.match(run(['--help']).stdout, /Usage: tuon/);
  assert.equal(run(['--unknown']).status, 2);
  const missing = run(['missing-fixture.tuon']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /missing-fixture.tuon/);
});
