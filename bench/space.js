import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parse } from '@datboi26/tuon';
import { armory, fileSizes, flat, storeHours, warehouse } from './workloads.js';

function compare(dataset) {
  const result = { dataset: dataset.name, records: dataset.count };
  for (const format of dataset.formats) {
    assert.deepStrictEqual(format.decode(), dataset.expected, dataset.name + ' in ' + format.name);
    result[format.name] = fileSizes(format.files);
  }
  return result;
}

// Keep the same bin order and every output field, varying only how much
// of the pattern is written explicitly. Table rows use one space per gap.
export function binSources(dataset) {
  const { bins } = dataset.expected;
  const assignment = key => dataset.source.split('\n').find(line => line.trimStart().startsWith(key + ' ='));
  function table(assignments, columns, entries) {
    const data = entries.map(bin => columns.map(key => bin[key]).join(' '));
    return ['bins[] {', ...assignments, columns.join(' '), ...data, '}', ''].join('\n');
  }
  const code = assignment('code');
  return {
    'List every field': table([], ['aisle', 'bay', 'shelf', 'code'], bins),
    'Generate the codes': table([code], ['aisle', 'bay', 'shelf'], bins),
    'Repeat one aisle': table([assignment('aisle'), code], ['bay', 'shelf'], bins.filter(b => b.aisle === 1)),
    'Use three ranges': dataset.source,
  };
}

export function spaceReport() {
  const bins = warehouse();
  const totals = [bins, storeHours(), armory(200), flat(1200)].map(compare);
  const stages = Object.entries(binSources(bins)).map(([label, source]) => {
    assert.deepStrictEqual(parse(source), bins.expected, label);
    return { label, ...fileSizes([source]) };
  });
  const stores = Array.from({ length: 6 }, (_, i) => ({ stores: i + 1, ...compare(storeHours(i + 1)) }));
  return { totals, stages, stores };
}

function summary({ dataset, stores, records, TUON, JSON, CSV }) {
  return {
    example: stores ? stores + (stores === 1 ? ' store' : ' stores') : dataset,
    records, TUON: TUON.bytes, JSON: JSON.bytes, CSV: CSV.bytes,
    'TUON gzip': TUON.gzip, 'JSON gzip': JSON.gzip, 'CSV gzip': CSV.gzip,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = spaceReport();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('UTF-8 input bytes and gzip bytes per example');
    console.table(report.totals.map(summary));
    console.log('Four TUON sources for the same warehouse');
    console.table(report.stages);
    console.log('Stores sharing one six-day schedule');
    console.table(report.stores.map(summary));
  }
}
