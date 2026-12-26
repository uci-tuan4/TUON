import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parse } from '@datboi26/tuon';

const read = file => readFileSync(new URL('../examples/' + file, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

export function fileSizes(files) {
  const bytes = files.reduce((sum, text) => sum + Buffer.byteLength(text), 0);
  const gzip = files.reduce((sum, text) => sum + gzipSync(text, { level: 9 }).length, 0);
  return { bytes, gzip };
}

// A favorable CSV baseline: columns and types are known to the reader and
// these fixtures need no quoted fields. Refuse data outside that subset.
function csv(header, rows) {
  const lines = [header];
  for (const row of rows) {
    if (row.some(cell => /[,"\r\n]/.test(cell))) throw new Error('Fixture needs quoted CSV fields.');
    lines.push(row.join(','));
  }
  return lines.join('\n') + '\n';
}

function rows(file) {
  return file.slice(0, -1).split('\n').slice(1).map(line => line.split(','));
}

function workload(name, collection, expected, source, toCsv, fromCsv) {
  const json = JSON.stringify(expected) + '\n';
  const files = toCsv(expected);
  return {
    name, collection, count: expected[collection].length, expected, source,
    revised: (data, text) => workload(name, collection, data, text, toCsv, fromCsv),
    // Model outputs must round-trip, including headers and parent indices.
    // The timing benchmark below only decodes known, well-formed inputs.
    decodeCsv(tables) {
      const data = fromCsv(tables);
      const encoded = toCsv(data);
      if (encoded.length !== tables.length || encoded.some((text, i) => text !== tables[i])) {
        throw new Error('Unexpected CSV header, row order or cell representation.');
      }
      return data;
    },
    formats: [
      { name: 'TUON', files: [source], decode: () => parse(source) },
      { name: 'JSON', files: [json], decode: () => JSON.parse(json) },
      { name: 'CSV', files, decode: () => fromCsv(files) },
    ],
  };
}

// Deterministic independent measurements. All values are explicit in all
// three formats. The TUON and CSV tables use one separator per field.
export function flat(count) {
  let seed = 1729;
  function draw(limit) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * limit / 2 ** 32);
  }
  const readings = Array.from({ length: count }, () => ({
    probe: 'P' + draw(256), time: 1700000000 + draw(86400), temp: (draw(650) - 200) / 10, rh: draw(101),
  }));
  const data = values => values.map(r => [r.probe, r.time, r.temp, r.rh]);
  const source = ['readings[] {', 'probe time temp rh', ...data(readings).map(r => r.join(' ')), '}', ''].join('\n');
  const toCsv = doc => [csv('probe,time,temp,rh', data(doc.readings))];
  return workload('Flat readings', 'readings', { readings }, source, toCsv, ([file]) => ({
    readings: rows(file).map(([probe, time, temp, rh]) => ({ probe, time: +time, temp: +temp, rh: +rh })),
  }));
}

// The space examples are flat, so CSV needs just one file in both cases.
// Construct their expected records independently of the TUON parser.
export function warehouse(aisles = 20, bays = 10, shelves = 6) {
  const source = read('warehouse.tuon')
    .replace('$A(1..2)', '$A(1..' + aisles + ')')
    .replace('$B(1..3)', '$B(1..' + bays + ')')
    .replace('$S(1..2)', '$S(1..' + shelves + ')');
  const bins = [];
  for (let aisle = 1; aisle <= aisles; aisle++) {
    for (let bay = 1; bay <= bays; bay++) {
      for (let shelf = 1; shelf <= shelves; shelf++) {
        bins.push({ aisle, bay, shelf, code: 'A' + aisle + '-B' + bay + '-S' + shelf });
      }
    }
  }
  const toCsv = doc => [csv('aisle,bay,shelf,code', doc.bins.map(b => [b.aisle, b.bay, b.shelf, b.code]))];
  return workload('Warehouse', 'bins', { bins }, source, toCsv, ([file]) => ({
    bins: rows(file).map(([aisle, bay, shelf, code]) => ({ aisle: +aisle, bay: +bay, shelf: +shelf, code })),
  }));
}

export function storeHours(stores = 200) {
  const source = read('hours.tuon').replace('$S(1..2)', '$S(1..' + stores + ')');
  const week = JSON.parse(read('hours.json')).hours.filter(h => h.store === 1);
  const hours = [];
  for (let store = 1; store <= stores; store++) {
    for (const day of week) hours.push({ ...day, store });
  }
  const toCsv = doc => [csv('store,day,opens,closes', doc.hours.map(h => [h.store, h.day, h.opens, h.closes]))];
  return workload('Store hours', 'hours', { hours }, source, toCsv, ([file]) => ({
    hours: rows(file).map(([store, day, opens, closes]) => ({ store: +store, day, opens, closes })),
  }));
}

// The CSV representation uses zero-based row positions as foreign keys.
// No JSON is embedded in a cell. Parent and child order are preserved.
function armoryCsv({ forge, weapons }) {
  const items = [], moves = [], tags = [];
  for (const [weaponId, w] of weapons.entries()) {
    items.push([w.maker, w.material, w.level, w.price, w.name, w.kind, w.damage]);
    for (const move of w.moves) {
      const moveId = moves.length;
      moves.push([weaponId, move.id, move.cost]);
      for (const tag of move.tags) tags.push([moveId, tag]);
    }
  }
  return [
    csv('maker,power.iron,power.ember', [[forge.maker, forge.power.iron, forge.power.ember]]),
    csv('maker,material,level,price,name,kind,damage', items),
    csv('weapon,id,cost', moves),
    csv('move,tag', tags),
  ];
}

function readArmory([forgeFile, itemFile, moveFile, tagFile]) {
  const [[maker, iron, ember]] = rows(forgeFile);
  const forge = { maker, power: { iron: +iron, ember: +ember } };
  const weapons = rows(itemFile).map(([maker, material, level, price, name, kind, damage]) =>
    ({ maker, material, level: +level, price: +price, name, kind, damage: +damage, moves: [] }));
  const moves = rows(moveFile).map(([weapon, id, cost]) => {
    const move = { id, cost: +cost, tags: [] };
    weapons[weapon].moves.push(move);
    return move;
  });
  for (const [move, tag] of rows(tagFile)) moves[move].tags.push(tag);
  return { forge, weapons };
}

export function armory(levels) {
  const source = read('armory.tuon')
    .replace('$L(1..3)', '$L(1..' + levels + ')')
    .replace('$L(100..300..100)', '$L(100..' + levels * 100 + '..100)');
  const fixture = JSON.parse(read('armory.json'));
  const expected = { forge: fixture.forge, weapons: [] };
  for (const material of ['Iron', 'Ember']) {
    const models = fixture.weapons.filter(w => w.material === material && w.level === 1);
    for (let level = 1; level <= levels; level++) {
      for (const model of models) {
        const name = material + ' ' + model.kind + ' +' + level;
        expected.weapons.push({ ...structuredClone(model), name, level, price: level * 100 });
      }
    }
  }
  return workload('Armory', 'weapons', expected, source, armoryCsv, readArmory);
}

// Each business case reads the checked JSON fixture independently of TUON.
// A list of strings becomes a table of (parent row, value) pairs in order.
function listTable(header, parents, key) {
  return csv(header, parents.flatMap((row, index) => row[key].map(value => [index, value])));
}

function joinList(file, parents, key) {
  for (const [index, value] of rows(file)) parents[index][key].push(value);
}

function subscriptionCsv({ catalog, plans }) {
  return [
    csv('product,usCents,caCents', [[catalog.product, catalog.usCents, catalog.caCents]]),
    csv('product,market,currency,seats,storageGB,sku,tier,monthlyCentsPerSeat', plans.map(p =>
      [p.product, p.market, p.currency, p.seats, p.storageGB, p.sku, p.tier, p.monthlyCentsPerSeat])),
    listTable('plan,feature', plans, 'features'),
  ];
}

function readSubscriptions([catalogFile, planFile, featureFile]) {
  const [[product, usCents, caCents]] = rows(catalogFile);
  const catalog = { product, usCents: +usCents, caCents: +caCents };
  const plans = rows(planFile).map(([product, market, currency, seats, storage, sku, tier, price]) => ({
    product, market, currency, seats: +seats, storageGB: +storage, sku, tier,
    monthlyCentsPerSeat: +price, features: [],
  }));
  joinList(featureFile, plans, 'features');
  return { catalog, plans };
}

function shippingCsv({ carrier, rates }) {
  return [
    csv('currency,localCents,regionalCents', [[carrier.currency, carrier.localCents, carrier.regionalCents]]),
    csv('currency,zone,deliveryDays,upToKg,weightFeeCents,code,service,baseCents', rates.map(r =>
      [r.currency, r.zone, r.deliveryDays, r.upToKg, r.weightFeeCents, r.code, r.service, r.baseCents])),
    listTable('rate,included', rates, 'includes'),
  ];
}

function readShipping([carrierFile, rateFile, inclusionFile]) {
  const [[currency, localCents, regionalCents]] = rows(carrierFile);
  const carrier = { currency, localCents: +localCents, regionalCents: +regionalCents };
  const rates = rows(rateFile).map(([currency, zone, days, kg, fee, code, service, base]) => ({
    currency, zone, deliveryDays: +days, upToKg: +kg, weightFeeCents: +fee, code,
    service, baseCents: +base, includes: [],
  }));
  joinList(inclusionFile, rates, 'includes');
  return { carrier, rates };
}

function onboardingCsv({ intake, cohorts }) {
  const steps = cohorts.flatMap((c, cohort) => c.steps.map(step => ({ cohort, ...step })));
  return [
    csv('year,course', [[intake.year, intake.course]]),
    csv('site,lead,quarter,startMonth,code,course', cohorts.map(c =>
      [c.site, c.lead, c.quarter, c.startMonth, c.code, c.course])),
    csv('cohort,day,owner', steps.map(s => [s.cohort, s.day, s.owner])),
    listTable('step,task', steps, 'tasks'),
  ];
}

function readOnboarding([intakeFile, cohortFile, stepFile, taskFile]) {
  const [[year, course]] = rows(intakeFile);
  const intake = { year: +year, course };
  const cohorts = rows(cohortFile).map(([site, lead, quarter, startMonth, code, course]) =>
    ({ site, lead, quarter: +quarter, startMonth: +startMonth, code, course, steps: [] }));
  const steps = rows(stepFile).map(([cohort, day, owner]) => {
    const step = { day: +day, owner, tasks: [] };
    cohorts[cohort].steps.push(step);
    return step;
  });
  joinList(taskFile, steps, 'tasks');
  return { intake, cohorts };
}

function example(name, collection, toCsv, fromCsv) {
  const file = name.toLowerCase();
  return workload(name, collection, JSON.parse(read(file + '.json')), read(file + '.tuon'), toCsv, fromCsv);
}

// Grow both weight ranges together. Build the expected rates independently
// from the first band of each zone in the checked JSON fixture.
export function shipping(bands) {
  const base = example('Shipping', 'rates', shippingCsv, readShipping);
  if (bands === undefined) return base;
  const source = base.source
    .replace('$W(1..3)', '$W(1..' + bands + ')')
    .replace('$W(0..200..100)', '$W(0..' + (bands - 1) * 100 + '..100)');
  const rates = [];
  for (const zone of new Set(base.expected.rates.map(r => r.zone))) {
    const services = base.expected.rates.filter(r => r.zone === zone && r.upToKg === 1);
    for (let kg = 1; kg <= bands; kg++) {
      for (const rate of services) {
        const code = zone + '-' + rate.service + '-' + kg + 'kg';
        rates.push({ ...rate, upToKg: kg, weightFeeCents: (kg - 1) * 100, code });
      }
    }
  }
  return base.revised({ carrier: base.expected.carrier, rates }, source);
}

export function businessWorkloads() {
  return [
    example('Subscriptions', 'plans', subscriptionCsv, readSubscriptions),
    shipping(),
    example('Onboarding', 'cohorts', onboardingCsv, readOnboarding),
  ];
}

export function workloads() {
  return [...businessWorkloads(), armory(3), armory(200), flat(1200)];
}
