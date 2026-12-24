import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { tokenize } from '../src/syntax.js';
import { armory, flat } from './workloads.js';

// Count changed positions, independent of indentation, line wrapping or byte
// length. Structural edits need a different metric and are deliberately rejected.
function differences(a, b) {
  if (Object.is(a, b)) return 0;
  const composite = v => v !== null && typeof v === 'object';
  if (!composite(a) && !composite(b)) return 1;
  assert.ok(composite(a) && composite(b) && Array.isArray(a) === Array.isArray(b), 'Shape changed');
  const keys = Object.keys(a);
  assert.equal(keys.length, Object.keys(b).length, 'Shape changed');
  let changes = 0;
  for (const key of keys) {
    assert.ok(Object.hasOwn(b, key), 'Missing key ' + key);
    changes += differences(a[key], b[key]);
  }
  return changes;
}

const positions = {
  TUON: text => text.split('\n').flatMap((line, i) => tokenize(line, i + 1).map(t => t.text)),
  JSON: JSON.parse,
  // The input generator rejects commas, quotes and line breaks in CSV cells.
  CSV: text => text.trimEnd().split('\n').map(line => line.split(',')),
};

export function countEdits(format, before, after) {
  const unpack = positions[format];
  return differences(before.map(unpack), after.map(unpack));
}

// Specify each target independently of TUON. A typo in a source replacement
// must fail the benchmark, even when it would produce a flattering edit count.
const changes = [
  {
    name: 'Iron power 12 to 16',
    edit: text => text.replace('power.iron = 12', 'power.iron = 16'),
    update({ forge, weapons }) {
      forge.power.iron = 16;
      for (const w of weapons) {
        if (w.material === 'Iron') w.damage = { Sword: 16, Dagger: 8, Axe: 32 }[w.kind];
      }
    },
  },
  {
    name: 'Rename forge',
    edit: text => text.replace('"North Forge"', '"Harbor Forge"'),
    update({ forge, weapons }) {
      forge.maker = 'Harbor Forge';
      for (const w of weapons) w.maker = forge.maker;
    },
  },
  {
    name: 'Sweep cost 4 to 6',
    edit: text => text.replace(/(sweep\s+)4\b/, (_, prefix) => prefix + '6'),
    update({ weapons }) {
      for (const w of weapons) {
        if (w.kind !== 'Sword') continue;
        w.moves[0].cost = 6;
        w.moves[1].cost = 7;
      }
    },
  },
];

function measure(dataset, change, collection) {
  const target = structuredClone(dataset.expected);
  change.update(target);
  const after = dataset.revised(target, change.edit(dataset.source));
  const affected = target[collection].filter((entry, i) =>
    !isDeepStrictEqual(entry, dataset.expected[collection][i])).length;
  assert.ok(affected > 0, 'Benchmark change must affect at least one record.');

  const result = { dataset: dataset.name, records: dataset.count, change: change.name, affected };
  for (const before of dataset.formats) {
    const revised = after.formats.find(f => f.name === before.name);
    assert.deepStrictEqual(before.decode(), dataset.expected);
    assert.deepStrictEqual(revised.decode(), target, before.name + ' did not reproduce ' + change.name);
    result[before.name] = countEdits(before.name, before.files, revised.files);
  }
  return result;
}

export function armoryEdits(levels) {
  const dataset = armory(levels);
  return changes.map(change => measure(dataset, change, 'weapons'));
}

export function editingBenchmarks() {
  const control = measure(flat(1200), {
    name: 'Correct one reading',
    edit: text => text.replace(/^(P\d+ \d+ )\S+/m, (_, start) => start + '21.5'),
    update({ readings }) { readings[0].temp = 21.5; },
  }, 'readings');
  return [...armoryEdits(3), ...armoryEdits(200), control];
}
