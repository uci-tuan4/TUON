import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse, TuonSyntaxError } from '@datboi26/tuon';
import { warehouse } from '../bench/workloads.js';

function snippets(file) {
  const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  return Array.from(text.matchAll(/^```([\w-]+)\n([\s\S]*?)^```$/gm),
    ([, language, source]) => ({ language, source }));
}

test('README warehouse matches the six-line playground preset byte for byte', () => {
  const { source } = snippets('README.md').find(block => block.language === 'tuon');
  const demo = warehouse();
  assert.equal(source, demo.source);
  assert.deepEqual(parse(source), demo.expected);
});

test('the agent guide runs its JavaScript checks against the printed TUON example', t => {
  const [input, check] = snippets('TUON-for-agents.md');
  assert.equal(input.language, 'tuon');
  assert.equal(check.language, 'js');
  const dir = mkdtempSync(join(tmpdir(), 'tuon-guide-'));
  const file = join(dir, 'rates.tuon');
  writeFileSync(file, input.source);
  t.after(() => { unlinkSync(file); rmdirSync(dir); });
  // Resolve the package import from this checkout, then read the temporary fixture.
  const code = 'process.chdir(process.argv[1]);\n' + check.source;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', code, dir],
    { encoding: 'utf8', cwd: new URL('../', import.meta.url) });
  assert.equal(output.trim(), '12 Local-Standard-1kg Regional-Signed-3kg');
});

test('README shipping and order examples decode to their documented JSON', () => {
  const blocks = snippets('README.md');
  const [shipping, orders] = blocks.filter(block => block.language === 'text');
  const expected = blocks.find(block => block.language === 'json');
  assert.deepEqual(parse(shipping.source), JSON.parse(expected.source));
  const orderFile = new URL('../examples/orders.json', import.meta.url);
  assert.deepEqual(parse(orders.source), JSON.parse(readFileSync(orderFile, 'utf8')));
});

test('every valid TUON example in the specification has matching JSON', () => {
  const blocks = snippets('SPEC.md').filter(block => ['tuon', 'json'].includes(block.language));
  assert.ok(blocks.length > 0);
  for (let i = 0; i < blocks.length; i += 2) {
    const input = blocks[i];
    const expected = blocks[i + 1];
    assert.equal(input.language, 'tuon');
    assert.equal(expected?.language, 'json', 'Missing JSON for ' + input.source);
    assert.deepEqual(parse(input.source), JSON.parse(expected.source), input.source);
  }
});

test('the invalid specification example reports the documented line and column', () => {
  const { source } = snippets('SPEC.md').find(block => block.language === 'tuon-invalid');
  assert.throws(() => parse(source), error => {
    assert.ok(error instanceof TuonSyntaxError);
    assert.equal(error.line, 3);
    assert.equal(error.column, 3);
    return true;
  });
});
