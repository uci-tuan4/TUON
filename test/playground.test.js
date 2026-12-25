import assert from 'node:assert/strict';
import test from 'node:test';
import { businessWorkloads, warehouse } from '../bench/workloads.js';
import { adjustments, byteLength, collections, convert, impact } from '../playground/model.js';

const presets = [warehouse(), ...businessWorkloads()];
for (const preset of presets) {
  test('playground matches the ' + preset.name + ' benchmark and compact download', () => {
    const { compact, count, bytes } = convert(preset.source);
    assert.deepEqual(JSON.parse(compact), preset.expected);
    assert.equal(count, preset.count);
    assert.equal(compact, preset.formats.find(f => f.name === 'JSON').files[0]);
    assert.equal(bytes, Buffer.byteLength(compact));
  });
}

function edit(name, index, value) {
  const { source } = presets.find(preset => preset.name.toLowerCase() === name);
  const { start, end } = adjustments(name, source)[index];
  const data = JSON.parse(convert(source.slice(0, start) + value + source.slice(end)).compact);
  return { data, change: impact(source, data) };
}

test('the six-line warehouse starts at 107 bytes and one more aisle adds 60 bins', () => {
  const { source } = warehouse();
  assert.equal(source.trimEnd().split('\n').length, 6);
  assert.equal(byteLength(source), 107);
  assert.equal(convert(source).bytes, 59171);
  const { data, change } = edit('warehouse', 0, 21);
  assert.equal(data.bins.length, 1260);
  assert.equal(data.bins.at(-1).code, 'A21-B10-S6');
  assert.equal(change, '1,260 bins (+60)');
  assert.equal(edit('warehouse', 1, 8).change, '960 bins (-240)');
  assert.equal(edit('warehouse', 2, 1).change, '200 bins (-1,000)');
});

test('business controls measure changed records against the original file', () => {
  const prices = edit('subscriptions', 0, 1500);
  assert.equal(prices.data.plans[1].monthlyCentsPerSeat, 3000);
  assert.equal(prices.change, '4 plans changed');
  assert.equal(edit('subscriptions', 1, 1800).change, '4 plans changed');
  assert.equal(edit('shipping', 0, 600).change, '6 rates changed');
  assert.equal(edit('shipping', 1, 900).change, '6 rates changed');
  assert.equal(edit('onboarding', 0, 2028).change, '8 cohorts changed');
  const schedule = edit('onboarding', 1, 2);
  assert.deepEqual(schedule.data.cohorts[0].steps.map(step => step.day), [2, 3, 6]);
  assert.equal(schedule.change, '8 cohorts changed');
});

test('custom documents keep their types, UTF-8 bytes and top-level counts', () => {
  const { count, compact, bytes } = convert('data {\n name = "茶"\n}');
  assert.equal(count, 1);
  assert.equal(bytes, Buffer.byteLength(compact));
  assert.deepEqual(collections(JSON.parse(compact)), [['data', [{ name: '茶' }]]]);
  assert.equal(convert('config {}\nitems[] {}\nprices[] {\n cents = $P(1..3)\n}').count, 3);
  assert.equal(convert('items[] {}').count, 0);
  assert.equal(impact(warehouse().source, { items: [] }), '');
  assert.deepEqual(adjustments('warehouse', 'custom {}'), []);
});

test('interactive parser reports locations and bounds user input and expansion', () => {
  assert.throws(() => convert('items[] {\n id\n ^\n}'), { line: 3, column: 2 });
  assert.throws(() => convert(' '.repeat(65_537)), /65,536/);
  assert.throws(() => convert('items[] {\n id = $I(1..20001)\n}'), /maxRows/);
});
