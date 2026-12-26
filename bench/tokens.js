import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { armory, businessWorkloads, flat, shipping, storeHours, warehouse } from './workloads.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
export const guides = { brief: read('AGENTS.md'), example: read('TUON-for-agents.md') };

// Keep Python and its tokenizer out of the parser, npm package and test suite.
export function tokenize(texts) {
  const file = fileURLToPath(new URL('./count_tokens.py', import.meta.url));
  const options = { input: JSON.stringify(texts), encoding: 'utf8', windowsHide: true };
  let result = spawnSync('uv', ['run', '--script', file], options);
  if (result.error?.code === 'ENOENT') {
    result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [file], options);
  }
  if (result.status !== 0) {
    throw new Error('Token counting requires uv or Python 3.10+ with tiktoken==0.12.0. ' +
      'See bench/README.md.\n' + (result.stderr || result.error?.message || ''));
  }
  return JSON.parse(result.stdout);
}

export function tokenReport(count = tokenize) {
  const cases = [...businessWorkloads(), shipping(100), warehouse(), storeHours(), flat(1200),
    storeHours(1), storeHours(2), armory(3), armory(200)];
  const texts = [];
  const add = file => texts.push(file) - 1;
  const docs = { 'AGENTS.md': add(guides.brief), 'TUON-for-agents.md': add(guides.example),
    'README.md': add(read('README.md')) };
  const inputs = cases.map(dataset => ({
    dataset: dataset.name, records: dataset.count,
    formats: dataset.formats.map(format => {
      assert.deepStrictEqual(format.decode(), dataset.expected, dataset.name + ' / ' + format.name);
      return { name: format.name, indices: format.files.map(add) };
    }),
  }));
  const { tiktoken, counts } = count(texts);
  const reports = {};
  for (const [encoding, tokens] of Object.entries(counts)) {
    const docsCost = Object.fromEntries(Object.entries(docs).map(([name, i]) => [name, tokens[i]]));
    const rows = inputs.map(({ dataset, records, formats }) => {
      const row = { dataset, records };
      for (const { name, indices } of formats) {
        row[name] = {
          files: indices.length,
          bytes: indices.reduce((sum, i) => sum + Buffer.byteLength(texts[i]), 0),
          tokens: indices.reduce((sum, i) => sum + tokens[i], 0),
        };
      }
      row.withBrief = row.TUON.tokens + docsCost['AGENTS.md'];
      row.withBoth = row.withBrief + docsCost['TUON-for-agents.md'];
      return row;
    });
    reports[encoding] = { guides: docsCost, rows };
  }
  return { tiktoken, reports };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { json: { type: 'boolean' } } });
  const result = tokenReport();
  if (values.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const [encoding, { guides, rows }] of Object.entries(result.reports)) {
      console.log('Input tokens · tiktoken ' + result.tiktoken + ' · ' + encoding);
      console.log('Extra context per file', guides);
      console.table(rows.map(({ dataset, records, TUON, JSON, CSV, withBrief, withBoth }) => ({
        dataset, records, TUON: TUON.tokens, JSON: JSON.tokens, CSV: CSV.tokens,
        'TUON + AGENTS': withBrief, 'TUON + both guides': withBoth,
      })));
    }
  }
}
