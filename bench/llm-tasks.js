import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { parse } from '@datboi26/tuon';
import { changes } from './edits.js';
import { businessWorkloads, flat, storeHours, warehouse } from './workloads.js';
import { guides } from './tokens.js';

// The reference answers come from the existing benchmark builders. Only
// the instruction, format conventions and (for edits) original reach the model.
export function tasks() {
  const generate = [
    {
      id: 'warehouse', kind: 'generate', target: warehouse(2, 3, 2),
      instruction: 'Create a bins array. List all combinations of integer aisle 1..2, bay 1..3 and shelf 1..2 in ascending order, shelf changing fastest and aisle slowest. Each bin has aisle, bay, shelf and a string code like A1-B2-S1 using its three numbers.',
    },
    {
      id: 'hours', kind: 'generate', target: storeHours(2),
      instruction: 'Create an hours array. For integer store 1 then 2, list day Mon, Tue, Wed, Thu, Fri, Sat in order. Use fields store, day, opens and closes. Times are strings. Mon through Wed run 09:00 to 18:00, Thu and Fri 09:00 to 20:00, Sat 10:00 to 16:00.',
    },
  ];
  const edit = [...businessWorkloads(), flat(12)].flatMap(before =>
    changes[before.collection].map(change => {
      const { id, instruction } = change;
      const expected = structuredClone(before.expected);
      change.update(expected);
      assert.notDeepStrictEqual(expected, before.expected);
      const target = before.revised(expected, change.edit(before.source));
      return { id, kind: 'edit', instruction, before, target };
    }));
  return [...generate, ...edit];
}

function source(dataset, format) {
  const input = dataset.formats.find(f => f.name === format);
  assert.deepStrictEqual(input.decode(), dataset.expected);
  // A blank line separates tables in one response. Each file ends in LF.
  return input.files.join('\n');
}

export function questions(selected, guide) {
  const context = { none: '', brief: guides.brief, both: guides.brief + '\n' + guides.example }[guide];
  return selected.flatMap(task => task.target.formats.map(({ name: format }) => {
    const answer = source(task.target, format);
    const prompt = [];
    if (format === 'TUON' && context) prompt.push(context);
    prompt.push('Return the complete ' + format + ' document only. No markdown, explanation, comments or code fences.');
    if (format === 'CSV') {
      prompt.push('Use unquoted comma-separated cells and plain decimal numbers. Keep headers and column order. ' +
        'Separate tables with one blank line. Parent indices are zero-based.');
      if (!task.before) prompt.push('Header: ' + answer.split('\n')[0]);
    }
    if (format === 'JSON') prompt.push('Use a compact JSON object with no extra whitespace.');
    if (format === 'TUON') prompt.push('Use TUON 0.2 syntax. Prefer short rules for repeated data.');
    prompt.push(task.instruction);
    if (task.before) {
      prompt.push('Preserve all other data, types and array order. Original ' + format + ':\n' + source(task.before, format));
    }
    return { task, format, prompt: prompt.join('\n\n'), answer };
  }));
}

function decode(text, format, target) {
  if (format === 'JSON') return JSON.parse(text);
  if (format === 'TUON') return parse(text, { maxRows: 1000, maxTemplateChars: 100000 });
  const tables = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n\n').map(t => t + '\n');
  return target.decodeCsv(tables);
}

// Scoring uses the entire typed document for success, including settings.
// A partial record score cannot turn an incorrect answer into a success.
export function grade({ task, format }, text) {
  const { collection, expected, count } = task.target;
  let data;
  try {
    data = decode(text, format, task.target);
  } catch {
    return { status: 'invalid', correct: 0, records: count };
  }
  const rows = data?.[collection];
  const length = Array.isArray(rows) ? rows.length : 0;
  const correct = expected[collection].filter((row, i) =>
    i < length && isDeepStrictEqual(rows[i], row)).length;
  const status = isDeepStrictEqual(data, expected) ? 'exact' : 'mismatch';
  return { status, correct, records: Math.max(count, length) };
}
