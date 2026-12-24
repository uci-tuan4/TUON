import assert from 'node:assert/strict';
import test from 'node:test';
import { armory, flat } from '../bench/workloads.js';

for (const dataset of [armory(3), armory(200), flat(1200)]) {
  test(dataset.name + ' ' + dataset.count + ' benchmark uses equivalent inputs', () => {
    for (const format of dataset.formats) {
      const decoded = format.decode();
      assert.equal((decoded.weapons ?? decoded.readings).length, dataset.count);
      assert.deepEqual(decoded, dataset.expected, format.name);
    }
  });
}
