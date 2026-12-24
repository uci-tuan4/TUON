import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { armoryEdits, countEdits, editingBenchmarks } from '../bench/edits.js';
import { businessWorkloads, fileSizes, shipping, storeHours, warehouse, workloads } from '../bench/workloads.js';

for (const dataset of workloads()) {
  test(dataset.name + ' ' + dataset.count + ' benchmark uses equivalent inputs', () => {
    for (const format of dataset.formats) {
      const decoded = format.decode();
      assert.equal(decoded[dataset.collection].length, dataset.count);
      assert.deepEqual(decoded, dataset.expected, format.name);
    }
  });
}

test('business inputs match the example files and count every CSV row and header', () => {
  const cases = businessWorkloads();
  assert.deepEqual(cases.map(d => d.name), ['Subscriptions', 'Shipping', 'Onboarding']);
  const expectedRows = {
    Subscriptions: [1, 8, 20],
    Shipping: [1, 12, 18],
    Onboarding: [1, 8, 24, 32],
  };
  for (const dataset of cases) {
    const path = '../examples/' + dataset.name.toLowerCase();
    const read = ext => readFileSync(new URL(path + ext, import.meta.url), 'utf8');
    assert.equal(dataset.source, read('.tuon').replace(/\r\n?/g, '\n'));
    assert.deepEqual(dataset.expected, JSON.parse(read('.json')));
    const { files } = dataset.formats.find(f => f.name === 'CSV');
    assert.deepEqual(files.map(file => file.trimEnd().split('\n').length - 1), expectedRows[dataset.name]);
  }
});

test('business benchmark CLI limits edit and JSON output to the three business cases', () => {
  const runner = fileURLToPath(new URL('../bench/run.js', import.meta.url));
  const text = execFileSync(process.execPath, [runner, '--business', '--edits', '--json'], { encoding: 'utf8' });
  const { results, edits } = JSON.parse(text);
  assert.deepEqual(results, []);
  assert.equal(edits.length, 6);
  assert.deepEqual(edits, editingBenchmarks(businessWorkloads()));
});

test('editing benchmarks include changed settings and keep record counts separate', () => {
  const rows = editingBenchmarks();
  assert.deepEqual(rows.map(r => [r.records, r.affected, r.TUON, r.JSON, r.CSV]), [
    [8, 4, 1, 5, 5],
    [8, 8, 2, 8, 8],
    [12, 6, 1, 7, 7],
    [12, 6, 1, 6, 6],
    [8, 8, 1, 24, 24],
    [8, 4, 1, 12, 12],
    [18, 9, 1, 10, 10],
    [18, 18, 1, 19, 19],
    [18, 6, 1, 12, 12],
    [1200, 600, 1, 601, 601],
    [1200, 1200, 1, 1201, 1201],
    [1200, 400, 1, 800, 800],
    [1200, 1, 1, 1, 1],
  ]);
});

test('measurements also scale to an intermediate number of levels', () => {
  const [iron, rename, sweep] = armoryEdits(7);
  assert.equal(iron.affected, 21);
  assert.equal(iron.JSON, 22);
  assert.equal(rename.CSV, 43);
  assert.equal(sweep.JSON, 28);
  assert.equal(sweep.TUON, 1);
});

test('three generated weight bands reproduce the checked shipping example', () => {
  const original = shipping();
  const generated = shipping(3);
  assert.deepEqual(generated.expected, original.expected);
  assert.deepEqual(generated.formats.map(f => f.files), original.formats.map(f => f.files));
});

test('the space benchmarks reproduce the small warehouse and hours fixtures', () => {
  for (const [name, sample] of [['warehouse', warehouse(2, 3, 2)], ['hours', storeHours(2)]]) {
    const read = ext => readFileSync(new URL('../examples/' + name + ext, import.meta.url), 'utf8');
    assert.equal(sample.source, read('.tuon').replace(/\r\n?/g, '\n'));
    const expected = JSON.parse(read('.json'));
    for (const format of sample.formats) {
      assert.deepEqual(format.decode(), expected, format.name);
    }
  }
});

test('space benchmark checks equivalent inputs, including every warehouse rewrite', () => {
  const runner = fileURLToPath(new URL('../bench/space.js', import.meta.url));
  const { totals, stages, stores } = JSON.parse(execFileSync(process.execPath, [runner, '--json'], { encoding: 'utf8' }));
  assert.deepEqual(totals.map(d => [d.dataset, d.records, d.TUON.bytes, d.JSON.bytes, d.CSV.bytes]), [
    ['Warehouse', 1200, 107, 59171, 19581],
    ['Store hours', 1200, 163, 70164, 23375],
    ['Armory', 1200, 769, 222933, 100501],
    ['Flat readings', 1200, 27986, 65167, 27971],
  ]);
  assert.deepEqual(stages.map(s => s.bytes), [19592, 8046, 326, 107]);
  assert.deepEqual(stores.map(s => s.records), [6, 12, 18, 24, 30, 36]);
  assert.equal(stores.find(s => s.TUON.bytes < s.CSV.bytes).stores, 2);
  // Compressed sizes can vary by zlib version.
  assert.ok(stores[0].CSV.gzip < stores[0].TUON.gzip);
  assert.ok(stores.at(-1).TUON.gzip < stores.at(-1).CSV.gzip);
});

test('each point in the shipping chart preserves all rates and changes only signed prices', () => {
  for (const bands of [3, 10, 25, 50, 75, 100]) {
    const rateCard = shipping(bands);
    assert.equal(rateCard.count, 4 * bands);
    assert.equal(rateCard.expected.rates.at(-1).code, 'Regional-Signed-' + bands + 'kg');
    const [, fee] = editingBenchmarks([rateCard]);
    assert.equal(fee.affected, 2 * bands);
    assert.deepEqual([fee.TUON, fee.JSON, fee.CSV], [1, 2 * bands, 2 * bands]);
  }
  const sizes = n => shipping(n).formats.map(f => fileSizes(f.files).bytes);
  assert.deepEqual(sizes(3), [564, 2221, 946]);
  assert.deepEqual(sizes(100), [567, 72866, 29555]);
});

test('count edited positions even when several change in one line or file', () => {
  assert.equal(countEdits('TUON', ['x = "North Forge"'], ['x="Harbor Forge"']), 1);
  assert.equal(countEdits('TUON', ['a   12   6'], ['a 16 8']), 2);
  assert.equal(countEdits('JSON', ['{"x":1, "y":[2,3]}'], ['{"y":[4,5],"x":1}']), 2);
  assert.equal(countEdits('CSV', ['a,b\n1,2\n', 'c\n3\n'], ['a,b\n2,3\n', 'c\n4\n']), 3);
});

test('ignore formatting differences and reject structural edits', () => {
  assert.equal(countEdits('TUON', ['x  =  1\n'], ['  x=1']), 0);
  assert.equal(countEdits('JSON', ['{"x":1}'], ['{ "x": 1 }\n']), 0);
  assert.throws(() => countEdits('JSON', ['[1,2]'], ['[1]']), /Shape changed/);
  assert.throws(() => countEdits('CSV', ['x\n1\n'], ['x\n1\n2\n']), /Shape changed/);
  assert.throws(() => countEdits('TUON', ['x=1'], ['x=1\ny=2']), /Shape changed/);
});
