import { spaceReport } from './space.js';
import { warehouse } from './workloads.js';
import { ink, muted, color, num, xml, text, box, line, header, figure } from './svg.js';

function floorPlan({ records, TUON, JSON, CSV }) {
  const source = warehouse().source.trimEnd().split('\n');
  const body = [
    header(34, 135, 'Complete TUON source'), header(530, 135, '20 aisles, 60 bins each'),
    box(34, 151, 438, 202, '#eef4f7', 10),
    '<g font-family="Consolas, Menlo, monospace" font-size="17">',
    ...source.map((s, i) =>
      `<text x="${s.startsWith('  ') ? 69 : 50}" y="${184 + 28 * i}" fill="${ink}">${xml(s.trimStart())}</text>`),
    '</g>',
    `<path d="M482 252h34m-9-9 9 9-9 9" stroke="${color.TUON}" stroke-width="3" fill="none"/>`,
    '<defs><g id="aisle">',
  ];
  // Each mark is one shelf in a bay. The grid repeats once per aisle.
  for (let bay = 0; bay < 10; bay++) {
    for (let shelf = 0; shelf < 6; shelf++) {
      body.push(box(bay * 7, shelf * 7, 5.6, 5.6, color.TUON, 0.8));
    }
  }
  body.push('</g></defs>');
  for (let i = 0; i < 20; i++) {
    body.push(`<use href="#aisle" x="${530 + i % 5 * 82}" y="${154 + Math.floor(i / 5) * 52}"/>`);
  }
  body.push(line(34, 384, 926, 384));
  const descriptions = [];
  for (const [i, [name, format]] of [['TUON', TUON], ['CSV', CSV], ['JSON', JSON]].entries()) {
    const x = 34 + i * 310;
    const ratio = format.bytes / TUON.bytes;
    const label = name === 'TUON' ? 'TUON' : name + '  ·  ' + num(ratio) + '× TUON';
    body.push(text(x, 421, label, 18, color[name], 700), text(x, 456, num(format.bytes) + ' bytes', 25, ink, 600));
    descriptions.push(name + ' uses ' + num(format.bytes) + ' bytes.');
  }
  return figure(488, `${TUON.bytes} bytes describe ${num(records)} warehouse bins`,
    'Each aisle has 10 bays with 6 shelves apiece. Each square represents one bin.',
    'Three ranges and a template produce codes from A1-B1-S1 to A20-B10-S6. ' + descriptions.join(' '), body);
}

function warehouseSteps(stages, { CSV }) {
  const notes = ['1,200 rows including the bin codes', '1,200 rows plus one code template',
    '60 bay and shelf pairs across 20 aisles', 'Aisles, bays and shelves all use ranges'];
  const body = [header(34, 139, 'TUON source'), header(417, 139, 'Uncompressed bytes'), line(34, 153, 926, 153)];
  for (const [i, stage] of stages.entries()) {
    const y = 198 + i * 79;
    const width = stage.bytes / stages[0].bytes * 401;
    body.push(text(34, y - 4, stage.label, 20, ink, 600), text(34, y + 22, notes[i], 17, muted),
      box(417, y - 10, 401, 21, '#eaf0f1'), box(417, y - 10, width.toFixed(2), 21, color.TUON),
      text(926, y + 7, num(stage.bytes), 21, ink, 600, 'end'));
  }
  const extra = stages[0].bytes - CSV.bytes;
  const saved = CSV.bytes - stages.at(-1).bytes;
  body.push(line(34, 486, 926, 486),
    text(34, 524, `The first version uses ${extra} more bytes than CSV. The last saves ${num(saved)} bytes compared with CSV.`, 18, ink));
  return figure(552, 'Where the warehouse saves space',
    'All four TUON files produce the same 1,200 bin records in the same order.',
    stages.map(s => s.label + ', ' + num(s.bytes) + ' bytes.').join(' '), body);
}

function crossover(stores) {
  const body = [line(480, 120, 480, 477)];
  const descriptions = [];
  function panel(x, title, metric, bottom, step) {
    const first = stores.find(row => row.TUON[metric] < row.CSV[metric]);
    const px = store => x + (store - 1) * 55;
    const py = bytes => 373 - (bytes - bottom) / step * 49;
    body.push(text(x - 42, 141, title, 21, ink, 600), box(px(first.stores) - 19, 164, 38, 247, '#dff4ee', 4));
    for (let i = 0; i <= 4; i++) {
      const value = bottom + step * i, y = py(value);
      body.push(line(x, y, x + 275, y), text(x - 11, y + 6, value, 16, muted, 400, 'end'));
    }
    for (const { stores: n } of stores) {
      const active = n === first.stores;
      body.push(text(px(n), 400, n, 17, active ? color.TUON : muted, active ? 700 : 400, 'middle'));
    }
    for (const name of ['CSV', 'TUON']) {
      const coords = stores.map(row => [px(row.stores), py(row[name][metric]).toFixed(1)]);
      const fill = color[name];
      body.push(`<polyline points="${coords.join(' ')}" stroke="${fill}" stroke-width="3" fill="none"/>`);
      for (const [cx, cy] of coords) {
        body.push(name === 'TUON' ? box(cx - 5, cy - 5, 10, 10, fill, 1) :
          `<circle cx="${cx}" cy="${cy}" r="5" fill="${fill}"/>`);
      }
      const end = stores.at(-1)[name][metric];
      body.push(text(x + 289, Math.round(py(end)) + 6, name, 17, fill, 700));
    }
    const caption = `${first.stores} stores · ${first.TUON[metric]} B in TUON vs ${first.CSV[metric]} B in CSV`;
    body.push(text(x + 137, 434, 'Number of stores', 16, muted, 500, 'middle'),
      text(x - 42, 474, caption, 18, color.TUON, 600));
    descriptions.push(title + ' first favor TUON at ' + caption + '.');
  }
  panel(80, 'Source bytes', 'bytes', 0, 200);
  panel(552, 'Gzip bytes', 'gzip', 80, 25);
  return figure(508, 'When does TUON take less space than CSV?',
    'Shading marks when TUON first saves space on a shared six-day schedule.',
    descriptions.join(' '), body);
}

function compressed(totals) {
  const body = [header(34, 136, '1,200 records'), header(192, 136, 'Format'),
    text(372, 136, 'Raw bytes', 17, muted, 600, 'end'), header(413, 136, 'Gzip bytes'), line(34, 150, 926, 150)];
  const names = ['TUON', 'JSON', 'CSV'];
  const longest = Math.max(...totals.flatMap(d => names.map(n => d[n].gzip)));
  const description = [];
  for (const [i, dataset] of totals.entries()) {
    const y = 176 + i * 112;
    body.push(text(34, y + 37, dataset.dataset, 18, ink, 600));
    for (const [j, format] of names.entries()) {
      const cy = y + j * 31, size = dataset[format];
      const width = Math.round(size.gzip / longest * 4300) / 10;
      body.push(text(192, cy + 6, format, 17, color[format], 700),
        text(372, cy + 6, num(size.bytes), 17, muted, 400, 'end'),
        box(413, cy - 8, width, 16, color[format], 1),
        text(Math.round(423 + width), cy + 6, num(size.gzip), 18, ink, 600));
    }
    description.push(dataset.dataset + ' in gzip bytes, ' + names.map(n => n + ' ' + num(dataset[n].gzip)).join(', ') + '.');
    if (i < totals.length - 1) body.push(line(34, y + 87, 926, y + 87));
  }
  return figure(610, 'Which savings survive gzip?',
    'Repeated rules keep TUON small. For independent sensor readings, CSV is slightly smaller.',
    description.join(' '), body);
}

export function spaceFigures() {
  const { totals, stores, stages } = spaceReport();
  const bins = totals.find(d => d.dataset === 'Warehouse');
  return {
    'warehouse-bins': floorPlan(bins),
    'warehouse-steps': warehouseSteps(stages, bins),
    'hours-crossover': crossover(stores),
    'space-gzip': compressed(totals),
  };
}
