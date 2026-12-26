import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { tokenize } from '../src/syntax.js';
import { armory, workloads } from './workloads.js';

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
const weaponChanges = [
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

export const changes = {
  plans: [
    {
      name: 'US base price 1200 to 1500 cents',
      id: 'price',
      instruction: 'Set the US base price to 1500 cents. Update US Core to that price and US Pro to double it.',
      edit: text => text.replace('usCents = 1200', 'usCents = 1500'),
      update({ catalog, plans }) {
        catalog.usCents = 1500;
        for (const plan of plans) {
          if (plan.market === 'US') plan.monthlyCentsPerSeat = plan.tier === 'Core' ? 1500 : 3000;
        }
      },
    },
    {
      name: 'Rename Reports to Analytics',
      id: 'feature',
      instruction: 'Rename every Reports feature to Analytics.',
      edit: text => text.replaceAll('Reports', 'Analytics'),
      update({ plans }) {
        for (const plan of plans) {
          plan.features = plan.features.map(feature => feature === 'Reports' ? 'Analytics' : feature);
        }
      },
    },
  ],
  rates: [
    {
      name: 'Local base rate 550 to 600 cents',
      id: 'local',
      instruction: 'Raise the local base rate from 550 to 600 cents, including the carrier setting and every local rate. Preserve the signed surcharge.',
      edit: text => text.replace('localCents = 550', 'localCents = 600'),
      update({ carrier, rates }) {
        carrier.localCents = 600;
        for (const rate of rates) {
          if (rate.zone === 'Local') rate.baseCents = rate.service === 'Standard' ? 600 : 850;
        }
      },
    },
    {
      name: 'Signature fee 250 to 350 cents',
      id: 'signature',
      instruction: 'Change the signed surcharge from 250 to 350 cents in every zone and weight band.',
      edit: text => text.replace('^+250', '^+350'),
      update({ rates }) {
        for (const rate of rates) {
          if (rate.service === 'Signed') rate.baseCents += 100;
        }
      },
    },
  ],
  cohorts: [
    {
      name: 'Move start from day 1 to day 2',
      id: 'day',
      instruction: 'Move every cohort start from day 1 to day 2. Shift every step by one day.',
      edit: text => text.replace(/(@intake\.course\s+)1\b/, (_, prefix) => prefix + '2'),
      update({ cohorts }) {
        for (const cohort of cohorts) {
          for (const step of cohort.steps) step.day++;
        }
      },
    },
    {
      name: 'Reassign the Austin lead',
      id: 'lead',
      instruction: 'Replace Rae Park with Morgan Lee as Austin lead and owner of all steps assigned to that lead.',
      edit: text => text.replace('"Rae Park"', '"Morgan Lee"'),
      update({ cohorts }) {
        for (const cohort of cohorts) {
          if (cohort.site !== 'Austin') continue;
          cohort.lead = 'Morgan Lee';
          for (const step of cohort.steps) {
            if (step.owner === 'Rae Park') step.owner = cohort.lead;
          }
        }
      },
    },
  ],
  weapons: weaponChanges,
  readings: [{
    name: 'Correct one reading',
    id: 'sensor',
    instruction: 'Set temp on the first reading to the number 21.5.',
    edit: text => text.replace(/^(P\d+ \d+ )\S+/m, (_, start) => start + '21.5'),
    update({ readings }) { readings[0].temp = 21.5; },
  }],
};

export function measureEdit(dataset, change) {
  const { collection } = dataset;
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
  return editingBenchmarks([armory(levels)]);
}

export function editingBenchmarks(datasets = workloads()) {
  return datasets.flatMap(dataset => changes[dataset.collection].map(change => measureEdit(dataset, change)));
}
