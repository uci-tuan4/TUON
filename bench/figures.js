import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'tuon';
import { changes, editingBenchmarks, measureEdit } from './edits.js';
import { businessWorkloads, fileSizes, flat, shipping } from './workloads.js';

// Self-contained SVGs for the READMEs. No timer samples or local fonts are
// embedded, so regenerating the illustrations does not rerun the speed tests.
const ink = '#132b42', muted = '#475f70', rule = '#d4dfe5';
const color = { TUON: '#007461', JSON: '#4858b8', CSV: '#b45017', both: '#455774' };
const num = value => value.toLocaleString('en-US');
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const text = (x, y, value, size = 18, fill = ink, weight = 400, anchor = 'start') =>
  `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${xml(value)}</text>`;
const box = (x, y, w, h, fill, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}"/>`;
const line = (x, y, x2, y2) => `<path d="M${x} ${y}L${x2} ${y2}" stroke="${rule}"/>`;
const header = (x, y, value) => text(x, y, value, 17, muted, 600);

function figure(height, title, subtitle, description, body) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}" role="img" aria-labelledby="title desc">`,
    `<title id="title">${xml(title)}</title>`,
    `<desc id="desc">${xml(subtitle + ' ' + description)}</desc>`,
    box(0, 0, 960, height, '#fff', 14),
    '<g font-family="Segoe UI, Helvetica, Arial, sans-serif" style="font-variant-numeric:tabular-nums">',
    text(34, 51, title, 32, ink, 700),
    text(34, 87, subtitle, 19, muted),
    text(926, 49, 'TUON', 20, color.TUON, 700, 'end'),
    ...body, '</g>', '</svg>', '',
  ].join('\n');
}

function subscriptions(example) {
  const [raise] = changes.plans;
  const counts = measureEdit(example, raise);
  const before = example.expected;
  const after = parse(raise.edit(example.source));
  const plans = (doc, tier) => doc.plans.filter(p => p.market === 'US' && p.tier === tier);
  const monthly = plan => '$' + plan.monthlyCentsPerSeat / 100;
  const arrow = (x, y) => `<path d="M${x} ${y}l-9 -5v10Z" fill="${color.TUON}"/>`;
  const connector = d => `<path d="${d}" fill="none" stroke="${color.TUON}" stroke-width="2.5"/>`;
  const body = [
    header(34, 139, 'Catalog price in cents'), header(304, 139, 'Tier rule'),
    header(638, 139, 'Plan code'), header(800, 139, 'USD per seat'),
    box(34, 213, 202, 96, color.TUON, 10),
    text(135, 249, 'usCents', 19, '#fff', 500, 'middle'),
    text(135, 283, before.catalog.usCents + ' → ' + after.catalog.usCents, 23, '#fff', 700, 'middle'),
    connector('M236 261H258Q268 261 268 251V207Q268 197 278 197H296'), arrow(304, 197),
    connector('M436 238V275'), `<path d="M436 284l-5 -10h10Z" fill="${color.TUON}"/>`,
  ];
  for (const [i, tier] of ['Core', 'Pro'].entries()) {
    const cy = 197 + i * 128;
    body.push(box(304, cy - 41, 264, 82, '#eef2f6', 9),
      text(328, cy - 7, tier, 20, ink, 700),
      text(328, cy + 23, i ? '^*2' : '@catalog.usCents', 19, color.TUON, 600),
      connector(`M568 ${cy}h30m0 -27v54`));
    const updated = plans(after, tier);
    for (const [j, plan] of plans(before, tier).entries()) {
      const y = cy - 27 + j * 54;
      const price = monthly(plan) + ' → ' + monthly(updated[j]);
      body.push(connector(`M598 ${y}h33`), arrow(638, y),
        box(638, y - 22, 288, 44, '#def4ec', 6),
        text(654, y + 6, plan.sku, 18, ink, 600),
        text(909, y + 6, price, 19, '#005d4e', 700, 'end'));
    }
  }
  body.push(line(34, 400, 926, 400),
    text(34, 437, 'The four Canadian plans use caCents and keep their original prices.', 18, muted));
  return figure(464, `One base price controls ${counts.affected} US plans`,
    'Both seat bundles use the same monthly price per seat. Pro costs twice as much as Core.',
    'Changing usCents from 1200 to 1500 raises Core from $12 to $15 and Pro from $24 to $30. Canadian prices stay fixed.', body);
}

function onboarding(example) {
  const [move] = changes.cohorts;
  const counts = measureEdit(example, move);
  const before = example.expected.cohorts;
  const after = parse(move.edit(example.source)).cohorts;
  const labels = ['Tour and badge', 'Set up checkout', 'Review first shift'];
  const rules = [before[0].steps[0].day + ' → ' + after[0].steps[0].day, '^+1', '^+3'];
  const center = i => 371 + i * 73 + (i >= 4 ? 10 : 0);
  const body = [header(34, 166, 'Step'), text(252, 166, 'TUON rule', 17, muted, 600, 'middle')];
  for (const i of [0, 4]) {
    const mid = (center(i) + center(i + 3)) / 2;
    body.push(line(center(i) - 32, 124, mid - 46, 124), line(mid + 46, 124, center(i + 3) + 32, 124),
      text(mid, 130, before[i].site, 19, ink, 600, 'middle'));
  }
  for (const [i, cohort] of before.entries()) {
    body.push(text(center(i), 166, 'Q' + cohort.quarter, 17, muted, 600, 'middle'));
  }
  for (const [j, label] of labels.entries()) {
    const y = 207 + 62 * j;
    body.push(text(34, y + 6, label), box(201, y - 21, 102, 42, j ? '#eef2f6' : color.TUON, 6),
      text(252, y + 7, rules[j], 20, j ? ink : '#fff', 600, 'middle'));
    if (j !== 2) body.push(`<path d="M252 ${y + 21}v15m-5 -5l5 5 5 -5" fill="none" stroke="${color.TUON}" stroke-width="2"/>`);
    for (const [i, cohort] of before.entries()) {
      const day = cohort.steps[j].day + '→' + after[i].steps[j].day;
      body.push(box(center(i) - 32, y - 21, 64, 42, '#def4ec', 6),
        text(center(i), y + 6, day, 18, '#005d4e', 600, 'middle'));
    }
  }
  body.push(line(34, 378, 926, 378), text(34, 418, 'Stored values changed', 19, ink, 600));
  for (const [i, format] of ['TUON', 'JSON', 'CSV'].entries()) {
    const x = 368 + i * 208;
    body.push(text(x, 418, format, 18, color[format], 700),
      text(x + 74, 419, counts[format], 24, ink, 700));
  }
  return figure(446, `One edit moves ${counts.JSON} onboarding steps`,
    'Move the first day from 1 to 2. The other two steps keep their spacing.',
    'Days 1, 2 and 5 become 2, 3 and 6 for all eight cohorts. TUON stores one change. JSON and CSV each store 24.', body);
}

function storage(datasets) {
  const body = [header(34, 137, 'Example'), header(183, 137, 'Format'),
    header(266, 137, 'Source bytes'), header(755, 137, 'Gzip bytes'), line(34, 152, 926, 152)];
  const summaries = [], gaps = [];
  for (const [i, dataset] of datasets.entries()) {
    const y = 182 + i * 123;
    body.push(text(34, y + 25, dataset.name, 18, ink, 600),
      text(34, y + 52, dataset.count + ' ' + dataset.collection, 17, muted));
    const summary = [], compressed = {};
    for (const [j, format] of dataset.formats.entries()) {
      const cy = y + 34 * j, fill = color[format.name];
      const { bytes, gzip } = fileSizes(format.files);
      compressed[format.name] = gzip;
      summary.push(`${format.name} ${num(bytes)} and ${num(gzip)}`);
      body.push(text(183, cy + 6, format.name, 17, fill, 700));
      for (const [x, value] of [[266, bytes], [755, gzip]]) {
        const width = Math.round(value * 0.158 * 10) / 10;
        body.push(box(x, cy - 9, width, 18, fill, 3), text(Math.round(x + width) + 10, cy + 6, num(value), 18, ink, 600));
      }
    }
    gaps.push(Math.abs(compressed.TUON - compressed.JSON));
    summaries.push(dataset.name + ' in source and gzip bytes, ' + summary.join(', ') + '.');
    if (i < datasets.length - 1) body.push(line(34, y + 95, 926, y + 95));
  }
  return figure(538, 'TUON uses fewer bytes before compression',
    `With gzip, TUON and compact JSON differ by at most ${Math.max(...gaps)} bytes across these examples.`,
    summaries.join(' '), body);
}

function editing(datasets) {
  const labels = {
    plans: ['Raise the US base price', 'Rename a feature'],
    rates: ['Raise the local base rate', 'Raise the signature fee'],
    cohorts: ['Move the start by a day', 'Reassign the Austin lead'],
    readings: ['Correct one reading'],
  };
  const body = [header(34, 137, 'Example'), header(190, 137, 'Change'),
    text(423, 137, 'TUON', 18, color.TUON, 700), text(554, 137, 'JSON or CSV', 18, color.both, 700)];
  const summaries = [];
  let y = 153;
  for (const dataset of [...datasets, flat(1200)]) {
    const edits = editingBenchmarks([dataset]);
    body.push(line(34, y, 926, y), text(34, y + 37, dataset.name, 18, ink, 600));
    for (const [i, edit] of edits.entries()) {
      assert.equal(edit.JSON, edit.CSV);
      const label = labels[dataset.collection][i];
      body.push(text(190, y + 37, label));
      for (const [x, count, fill] of [[423, edit.TUON, color.TUON], [554, edit.JSON, color.both]]) {
        body.push(text(x, y + 37, count, 19, fill, 700));
        for (let n = 0; n < count; n++) body.push(box(x + 34 + n * 14, y + 24, 11, 14, fill, 2));
      }
      summaries.push(`${label}, ${edit.TUON} in TUON and ${edit.JSON} each in JSON and CSV.`);
      y += 46;
    }
    y += 14;
  }
  return figure(y + 10, 'How many values change with each revision?',
    'Each mark represents one stored value. JSON and CSV have the same count in every row.',
    summaries.join(' '), body);
}

function shippingPoint(bands) {
  const dataset = shipping(bands);
  const [, fee] = changes.rates;
  const edits = measureEdit(dataset, fee);
  assert.equal(edits.JSON, edits.CSV);
  const bytes = Object.fromEntries(dataset.formats.map(f => [f.name, fileSizes(f.files).bytes]));
  return { rates: dataset.count, bytes, edits: { TUON: edits.TUON, both: edits.JSON } };
}

function growth(points) {
  const first = points[0], last = points.at(-1);
  const body = [line(484, 124, 484, 471)];
  function plot(x, title, key, step, series) {
    body.push(text(x - 45, 143, title, 21, ink, 600));
    const plotX = n => x + n / last.rates * 276;
    const plotY = n => 410 - n / step * 56;
    for (let i = 0; i <= 4; i++) {
      const tick = step * i, y = plotY(tick);
      const value = tick >= 1000 ? tick / 1000 + 'k' : tick;
      body.push(line(x, y, x + 276, y), text(x - 10, y + 5, value, 16, muted, 400, 'end'),
        text(plotX(i * 100), 448, i * 100, 16, muted, 400, 'middle'));
    }
    body.push(text(x + 138, 478, 'Shipping rates', 17, muted, 600, 'middle'));
    for (const format of series) {
      const fill = color[format];
      const coords = points.map(p => [plotX(p.rates).toFixed(1), plotY(p[key][format]).toFixed(1)]);
      body.push(`<polyline points="${coords.join(' ')}" fill="none" stroke="${fill}" stroke-width="3.5"/>`);
      for (const [px, py] of coords) body.push(`<circle cx="${px}" cy="${py}" r="4.5" fill="${fill}"/>`);
      const end = last[key][format], y = Math.round(plotY(end));
      const label = format === 'both' ? 'JSON, CSV' : format;
      const amount = format === 'both' ? num(end) + ' each' : num(end);
      body.push(text(x + 290, y - 6, label, 17, fill, 700), text(x + 290, y + 17, amount, 18, ink, 600));
    }
  }
  plot(83, 'Source bytes', 'bytes', 20000, ['JSON', 'CSV', 'TUON']);
  plot(551, 'Values changed per fee increase', 'edits', 50, ['both', 'TUON']);
  return figure(505, `${last.rates - first.rates} more shipping rates, ${last.bytes.TUON - first.bytes.TUON} more TUON bytes`,
    'Each weight band adds four rates. Two of them include the signature fee.',
    `At ${last.rates} rates, TUON uses ${num(last.bytes.TUON)} bytes, JSON ${num(last.bytes.JSON)} and CSV ${num(last.bytes.CSV)}. ` +
    `A fee change affects one TUON value or ${last.edits.both} values each in JSON and CSV.`, body);
}

const datasets = businessWorkloads();
const points = [3, 10, 25, 50, 75, 100].map(shippingPoint);
const figures = {
  'subscription-prices': subscriptions(datasets.find(d => d.collection === 'plans')),
  'onboarding-days': onboarding(datasets.find(d => d.collection === 'cohorts')),
  'business-size': storage(datasets),
  'business-edits': editing(datasets),
  'shipping-growth': growth(points),
};

const check = process.argv.includes('--check');
const dir = new URL('./figures/', import.meta.url);
if (!check) mkdirSync(dir, { recursive: true });
for (const [name, svg] of Object.entries(figures)) {
  const file = new URL(name + '.svg', dir);
  if (check) {
    const saved = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    assert.ok(saved === svg, name + ' is out of date. Run npm run bench:figures.');
  } else writeFileSync(file, svg);
  console.log((check ? 'Checked ' : 'Wrote ') + name + '.svg');
}
console.table(points.map(({ rates, bytes, edits }) => ({
  rates, ...bytes, 'TUON edits': edits.TUON, 'JSON edits': edits.both, 'CSV edits': edits.both,
})));
