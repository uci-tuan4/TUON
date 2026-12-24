import { layout } from './layout.js';
import { bind, finish, Pending } from './references.js';
import { checkedNumber, readBlocks, TuonSyntaxError } from './syntax.js';

export { TuonSyntaxError };

// Define own data properties, including keys such as "__proto__" and "constructor".
function define(object, key, value) {
  if (Object.hasOwn(Object.prototype, key)) {
    Object.defineProperty(object, key, { value, writable: true, enumerable: true, configurable: true });
  } else {
    object[key] = value;
  }
}

function write(object, path, value) {
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    if (!Object.hasOwn(object, key)) define(object, key, {});
    object = object[key];
  }
  define(object, path.at(-1), value);
}

function read(object, path) {
  for (const key of path) object = object[key];
  return object;
}

// Named MITO choices share one index. The last new name varies fastest.
function* combinations(genes, count) {
  const dimensions = [...genes].reverse();
  const indices = new Map();
  for (let i = 0; i < count; i++) {
    let n = i;
    for (const [name, size] of dimensions) {
      indices.set(name, n % size);
      n = Math.floor(n / size);
    }
    yield indices;
  }
}

function arithmetic(previous, { operator, amount, token }) {
  if (typeof previous !== 'number') {
    throw new TuonSyntaxError(token, 'ECHO arithmetic requires a numeric value.');
  }
  switch (operator) {
    case '+': return checkedNumber(previous + amount, token);
    case '-': return checkedNumber(previous - amount, token);
    case '*': return checkedNumber(previous * amount, token);
    case '/': return checkedNumber(previous / amount, token);
  }
}

function resolve(cell, indices, scope, history, path) {
  if (cell.kind === 'choice') cell = cell.choices[indices.get(cell.gene)];
  if (cell.kind === 'literal') return cell.value;
  if (cell.kind === 'range') return Number(cell.start + BigInt(indices.get(cell.gene)) * cell.step);
  if (cell.kind !== 'echo') return bind(cell, scope);

  const { back, operator, token } = cell;
  if (back > history.length) {
    throw new TuonSyntaxError(token, 'ECHO ' + token.text + ' has no matching previous entry in this group.');
  }
  const previous = read(history.at(-back), path);
  if (!operator) return previous;
  if (previous instanceof Pending) return new Pending(token, () => [previous], ([v]) => arithmetic(v, cell));
  return arithmetic(previous, cell);
}

function newRecord(assignments, indices, parent) {
  const scope = { item: {}, parent };
  for (const { path, value } of assignments) write(scope.item, path, resolve(value, indices, scope));
  return scope;
}

// The output array doubles as ECHO history. Only a new logical sibling pushes
// an entry, so continuation rows never change the distance measured by ^.
function emit(group, history, row, indices, parent, assignments = []) {
  const first = row[group.fields[0].column];
  const continuing = first.kind === 'continue';
  if (continuing && !history.length) {
    throw new TuonSyntaxError(first.token, 'No previous object for VINE to continue.');
  }
  const scope = continuing ? { item: history.at(-1), parent } : newRecord(assignments, indices, parent);
  const { item } = scope;

  for (const { column, path } of group.fields) {
    const cell = row[column];
    if ((cell.kind === 'continue') !== continuing) {
      throw new TuonSyntaxError(cell.token, 'Continue all scalar columns at this level together, or copy with ^.');
    }
    if (!continuing) write(item, path, resolve(cell, indices, scope, history, path));
  }
  if (!continuing) history.push(item);

  for (const { column, path } of group.lists) {
    if (!continuing) write(item, path, []);
    const list = read(item, path);
    const cell = row[column];
    if (cell.kind !== 'continue') list.push(resolve(cell, indices, scope, list, []));
  }
  for (const { path, child } of group.children) {
    if (!continuing) write(item, path, []);
    emit(child, read(item, path), row, indices, scope);
  }
}

/** Decode a TUON document into an ordinary JSON-compatible object. */
export function parse(source, { maxRows = 100_000, maxTemplateChars = 16_000_000 } = {}) {
  if (typeof source !== 'string') throw new TypeError('Expected TUON source text.');
  if (!Number.isSafeInteger(maxRows) || maxRows < 1) {
    throw new RangeError('maxRows must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(maxTemplateChars) || maxTemplateChars < 1) {
    throw new RangeError('maxTemplateChars must be a positive safe integer.');
  }
  const document = {};
  const globalScope = { item: document };
  let remaining = maxRows;
  for (const block of readBlocks(source)) {
    if (Object.hasOwn(document, block.name)) {
      throw new TuonSyntaxError(block.token, 'Duplicate block: ' + block.name);
    }
    const { root, assignments } = layout(block);
    let variants = 1;
    for (const size of block.genes.values()) variants *= size;
    if (!block.many && variants > 1) {
      throw new TuonSyntaxError(block.token, 'Use ' + block.name + '[] for multiple MITO combinations.');
    }

    // Guard the Cartesian product before generating any of its records.
    const emptyArray = block.many && !block.header && !assignments.length;
    const rowCount = emptyArray ? 0 : Math.max(1, block.rows.length);
    remaining -= variants * rowCount;
    if (remaining < 0) {
      throw new TuonSyntaxError(block.token, 'Expanded document exceeds maxRows (' + maxRows + ').');
    }

    const records = [];
    for (const indices of combinations(block.genes, variants)) {
      if (!block.header) {
        if (!emptyArray) records.push(newRecord(assignments, indices, globalScope).item);
        continue;
      }
      const history = [];
      for (const row of block.rows) emit(root, history, row, indices, globalScope, assignments);
      for (const record of history) records.push(record);
    }
    define(document, block.name, block.many ? records : records[0]);
  }
  if (!Object.keys(document).length) {
    throw new TuonSyntaxError({ line: 1, column: 1 }, 'Expected a named block.');
  }
  finish(document, { chars: maxTemplateChars });
  return document;
}
