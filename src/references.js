import { TuonSyntaxError } from './syntax.js';

// VINE determines the object graph before names are bound. A pending cell
// remembers its original record even if a later ECHO copies it.
export class Pending {
  constructor(token, inputs, compute) {
    this.token = token;
    this.inputs = inputs;
    this.compute = compute;
  }

  // Walk dependencies explicitly. A forward reference can reach through
  // thousands of ECHO operations before the first record is visited.
  get(budget) {
    if (!this.compute) return this.value;
    const stack = [];
    function push(cell) {
      if (cell.busy) throw new TuonSyntaxError(cell.token, 'Circular reference at ' + cell.token.text);
      cell.busy = true;
      stack.push({ cell, args: cell.inputs(), next: 0 });
      cell.inputs = null;
    }
    push(this);
    while (stack.length) {
      const frame = stack.at(-1);
      const { cell, args, next } = frame;
      if (next === args.length) {
        cell.value = cell.compute(args, budget);
        cell.compute = null;
        cell.busy = false;
        stack.pop();
        continue;
      }
      const input = args[next];
      if (input instanceof Pending && input.compute) {
        push(input);
      } else {
        if (input instanceof Pending) args[next] = input.value;
        frame.next++;
      }
    }
    return this.value;
  }
}

function lookup(scope, path, token) {
  // Resolve the first segment in the nearest enclosing record. Further
  // segments must belong to that value, never its JavaScript prototype.
  while (scope && !Object.hasOwn(scope.item, path[0])) scope = scope.parent;
  let value = scope?.item;
  for (const key of path) {
    if (value === null || typeof value !== 'object' || value instanceof Pending ||
        Array.isArray(value) !== (typeof key === 'number') || !Object.hasOwn(value, key)) {
      throw new TuonSyntaxError(token, 'Unknown reference in ' + token.text);
    }
    value = value[key];
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Pending)) {
    throw new TuonSyntaxError(token, 'Reference must select a scalar field: ' + token.text);
  }
  return value;
}

export function bind(cell, scope) {
  const { token } = cell;
  if (cell.kind === 'reference') {
    return new Pending(token, () => [lookup(scope, cell.path, token)], ([value]) => value);
  }
  const inputs = () => cell.parts.map(part => typeof part === 'string' ? part : lookup(scope, part, token));
  return new Pending(token, inputs, (parts, budget) => {
    // A short chain of doubled placeholders can otherwise grow exponentially.
    for (let i = 0; i < parts.length; i++) {
      parts[i] = String(parts[i]);
      budget.chars -= parts[i].length;
      if (budget.chars < 0) throw new TuonSyntaxError(token, 'Interpolation exceeds maxTemplateChars.');
    }
    return parts.join('');
  });
}

export function finish(object, budget) {
  for (const key of Object.keys(object)) {
    const value = object[key];
    if (value instanceof Pending) object[key] = value.get(budget);
    else if (value !== null && typeof value === 'object') finish(value, budget);
  }
}
