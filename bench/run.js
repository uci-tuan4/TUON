import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { businessWorkloads, workloads } from './workloads.js';
import { editingBenchmarks } from './edits.js';

const samples = 11;
const batchTargetMs = 15;

function measure({ name, files, decode }, expected) {
  assert.deepStrictEqual(decode(), expected, name + ' must restore the same typed data');
  const bytes = files.reduce((sum, text) => sum + Buffer.byteLength(text), 0);
  const gzip = files.reduce((sum, text) => sum + gzipSync(text, { level: 9 }).length, 0);

  // Exclude source generation, file I/O, compression and correctness checks.
  // Calibrate batches to reduce timer noise on small documents.
  let last;
  function batch(n) {
    const start = performance.now();
    for (let i = 0; i < n; i++) last = decode();
    return performance.now() - start;
  }
  batch(5);
  let iterations = 1;
  while (batch(iterations) < batchTargetMs && iterations < 65536) iterations *= 2;
  const times = Array.from({ length: samples }, () => batch(iterations) * 1000 / iterations);
  times.sort((a, b) => a - b);
  assert.deepStrictEqual(last, expected);
  return { format: name, files: files.length, bytes, gzip, medianUs: +times[Math.floor(samples / 2)].toFixed(2) };
}

const environment = { node: process.version, platform: process.platform, arch: process.arch, samples };
const datasets = process.argv.includes('--business') ? businessWorkloads() : workloads();
const results = [];
if (!process.argv.includes('--edits')) {
  for (const dataset of datasets) {
    for (const format of dataset.formats) {
      results.push({ dataset: dataset.name, records: dataset.count, ...measure(format, dataset.expected) });
    }
  }
}
const edits = editingBenchmarks(datasets);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ environment, results, edits }, null, 2));
} else {
  console.log('Node ' + environment.node + ' · ' + environment.platform + ' ' + environment.arch);
  if (results.length) {
    console.table(results);
    console.log('UTF-8 bytes, gzip bytes and median microseconds per full decode over ' + samples + ' warmed batches.');
  }
  console.log('\nEditing effort · changed source values per format');
  console.table(edits);
  console.log('Affected counts changed records. Edit counts include settings and exclude editor actions.');
  console.log('All formats reproduced identical data before and after each edit. See bench/README.md.');
}
