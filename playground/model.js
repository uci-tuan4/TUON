import { parse } from '../src/parse.js';

const utf8 = new TextEncoder();
export const byteLength = text => utf8.encode(text).byteLength;
export const inputLimit = 64 * 1024;

// Count records in top-level arrays, excluding shared settings blocks.
// For object-only documents each named object is one record.
export function collections(data) {
  const lists = Object.entries(data).filter(([, value]) => Array.isArray(value));
  return lists.length ? lists : Object.entries(data).map(([name, value]) => [name, [value]]);
}

// Compare only the example's main list. Each preset has one, alongside any
// settings objects. A new list length makes a by-position diff misleading.
const originals = new Map();
export function impact(preset, data) {
  if (!originals.has(preset)) {
    const [name, rows] = collections(parse(preset))[0];
    originals.set(preset, { name, rows: rows.map(row => JSON.stringify(row)) });
  }
  const { name, rows } = originals.get(preset);
  const list = data[name];
  if (!Array.isArray(list)) return '';
  const quantity = count => count.toLocaleString('en-US') + ' ' + (count === 1 ? name.slice(0, -1) : name);
  const delta = list.length - rows.length;
  if (delta) return quantity(list.length) + ' (' + (delta > 0 ? '+' : '') + delta.toLocaleString('en-US') + ')';
  const changed = list.filter((row, i) => JSON.stringify(row) !== rows[i]).length;
  return changed ? quantity(changed) + ' changed' : quantity(list.length);
}

export function convert(source) {
  if (source.length > inputLimit) throw new Error('The playground accepts up to 65,536 characters.');
  const data = parse(source, { maxRows: 20_000, maxTemplateChars: 1_000_000 });
  const count = collections(data).reduce((total, [, rows]) => total + rows.length, 0);
  // Stop large repeated literals before constructing an oversized preview.
  let budget = 4_000_000;
  const compact = JSON.stringify(data, (key, value) => {
    budget -= key.length + (typeof value === 'string' ? value.length : 0) + 1;
    if (budget < 0) throw new Error('Output too large for the playground. Try a smaller range.');
    return value;
  }) + '\n';
  return { compact, count, bytes: byteLength(compact) };
}

// Each control edits a single number in the actual source. Hide it if the
// user deletes the corresponding field or replaces its simple expression.
const range = (label, field, id) => ({
  label, pattern: new RegExp('^\\s*' + field + '\\s*=\\s*\\$' + id + '\\(1\\.\\.(\\d+)\\)\\s*$', 'm'),
});
const price = (label, field) => ({
  label, step: 50, min: 0, pattern: new RegExp('^\\s*' + field + '\\s*=\\s*(\\d+)\\s*$', 'm'),
});

const controls = {
  warehouse: [range('Aisles', 'aisle', 'A'), range('Bays', 'bay', 'B'), range('Shelves', 'shelf', 'S')],
  subscriptions: [price('US price (¢)', 'usCents'), price('CA price (¢)', 'caCents')],
  shipping: [price('Local (¢)', 'localCents'), price('Regional (¢)', 'regionalCents')],
  onboarding: [
    { label: 'Year', pattern: /^\s*year\s*=\s*(\d+)\s*$/m },
    { label: 'First day', pattern: /^\s*@intake\.course\s+(\d+)\s+@lead\s/m },
  ],
};

export function adjustments(example, text) {
  return controls[example].flatMap(({ label, pattern, min = 1, step = 1 }) => {
    const match = pattern.exec(text);
    if (!match) return [];
    const value = Number(match[1]);
    if (!Number.isSafeInteger(value) || value < min) return [];
    const start = match.index + match[0].lastIndexOf(match[1]);
    return [{ label, value, min, step, start, end: start + match[1].length }];
  });
}
