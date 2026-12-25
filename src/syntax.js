export class TuonSyntaxError extends SyntaxError {
  constructor({ line, column }, message) {
    super('Line ' + line + ', column ' + column + ': ' + message);
    this.name = 'TuonSyntaxError';
    this.line = line;
    this.column = column;
  }
}

const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
export const fieldName = /^([A-Za-z_][\w-]*)(\[\])?$/;

// Read quoted strings before punctuation. A pipe inside a string is just text.
export function tokenize(text, line) {
  const pattern = /"(?:[^"\\]|\\.)*"|["{}()=|│]|[^\s"{}()=|│]+/gu;
  const tokens = [];
  for (const match of text.matchAll(pattern)) {
    const token = { text: match[0], line, column: match.index + 1 };
    if (token.text === '"') throw new TuonSyntaxError(token, 'Unterminated string.');
    tokens.push(token);
  }
  return tokens;
}

export function checkedNumber(value, token) {
  if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) {
    throw new TuonSyntaxError(token, 'Numeric value is not finite or exceeds the safe integer range.');
  }
  return value;
}

function referencePath(text, token) {
  const keys = [];
  for (const part of text.split('.')) {
    const match = /^([A-Za-z_][\w-]*)((?:\[(?:0|[1-9]\d*)\])*)$/.exec(part);
    if (!match) throw new TuonSyntaxError(token, 'Invalid reference path: ' + text);
    keys.push(match[1]);
    for (const index of match[2].matchAll(/\[(\d+)\]/g)) {
      keys.push(checkedNumber(Number(index[1]), token));
    }
  }
  return keys;
}

// Decode JSON escapes first. A doubled dollar before a brace escapes a placeholder.
function stringCell(token) {
  let value;
  try {
    value = JSON.parse(token.text);
  } catch {
    throw new TuonSyntaxError(token, 'Invalid JSON string escape or control character.');
  }
  const parts = [];
  let offset = 0;
  for (const match of value.matchAll(/\$\$\{|\$\{([^}]*)\}|\$\{/g)) {
    parts.push(value.slice(offset, match.index));
    if (match[0] === '$${') parts.push('${');
    else if (match[1] === undefined) throw new TuonSyntaxError(token, 'Unclosed interpolation.');
    else parts.push(referencePath(match[1].replace(/^@/, ''), token));
    offset = match.index + match[0].length;
  }
  if (!parts.length) return { kind: 'literal', token, value };
  parts.push(value.slice(offset));
  return { kind: 'template', token, parts };
}

function atom(token) {
  const s = token.text;
  if (s.startsWith('"')) return stringCell(token);
  if (s.startsWith('@')) return { kind: 'reference', token, path: referencePath(s.slice(1), token) };
  if (/[$^(){}\[\],=|│]/u.test(s)) {
    throw new TuonSyntaxError(token, 'Expected a literal. Quote strings containing reserved symbols.');
  }
  let value = s;
  if (number.test(s)) value = checkedNumber(Number(s), token);
  else if (s === 'true' || s === 'false' || s === 'null') value = JSON.parse(s);
  return { kind: 'literal', token, value };
}

// Never allocate an array of range values. A signed stride and an index suffice.
function range(token, text) {
  const match = /^(-?\d+)\s*\.\.\s*(-?\d+)(?:\s*\.\.\s*(-?\d+))?$/.exec(text);
  if (!match) throw new TuonSyntaxError(token, 'Expected an integer range like 1..5 or 1..9..2.');
  const [start, end, stride] = match.slice(1).map(s =>
    s === undefined ? undefined : BigInt(checkedNumber(Number(s), token)));
  const step = stride ?? (end < start ? -1n : 1n);
  if (step === 0n || (end - start) * step < 0n) {
    throw new TuonSyntaxError(token, 'Range step must be nonzero and move toward the endpoint.');
  }
  const size = checkedNumber(Number((end - start) / step + 1n), token);
  return { kind: 'range', token, gene: token.text, start, step, size };
}

function gene(token, options, genes) {
  const name = token.text;
  let cell;
  if (options.some(t => !t.text.startsWith('"') && t.text.includes('..'))) {
    cell = range(token, options.map(t => t.text).join(' '));
  } else {
    const choices = [];
    for (const [i, option] of options.entries()) {
      if (i % 2 === 0) {
        if (option.text === '|') throw new TuonSyntaxError(option, 'Missing option in ' + name + '.');
        choices.push(atom(option));
      } else if (option.text !== '|') {
        throw new TuonSyntaxError(option, 'Expected | or ) in ' + name + '.');
      }
    }
    if (options.length % 2 === 0) throw new TuonSyntaxError(token, 'Missing option in ' + name + '.');
    cell = { kind: 'choice', token, gene: name, choices, size: choices.length };
  }
  const count = genes.get(name);
  if (count !== undefined && count !== cell.size) {
    throw new TuonSyntaxError(token, name + ' requires ' + count + ' options, got ' + cell.size + '.');
  }
  genes.set(name, cell.size);
  return cell;
}

function echo(token) {
  const match = /^(\^+)(?:([+*/-])(.+))?$/.exec(token.text);
  if (!match || (match[2] && !number.test(match[3]))) {
    throw new TuonSyntaxError(token, 'Invalid lookback. Use ^, ^^ or a numeric operation such as ^*2.');
  }
  const [, carets, operator, operand] = match;
  const amount = operator ? checkedNumber(Number(operand), token) : undefined;
  if (operator === '/' && amount === 0) throw new TuonSyntaxError(token, 'Division by zero.');
  return { kind: 'echo', token, back: carets.length, operator, amount };
}

function cells(tokens, genes) {
  const result = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i++];
    const s = token.text;
    if (s === '│' || s === '|') {
      result.push({ kind: 'continue', token });
    } else if (s.startsWith('^')) {
      result.push(echo(token));
    } else if (s.startsWith('$')) {
      if (!/^\$[A-Za-z_][\w-]*$/.test(s) || tokens[i++]?.text !== '(') {
        throw new TuonSyntaxError(token, 'Expected a named choice such as $M(US | CA).');
      }
      const start = i;
      while (i < tokens.length && tokens[i].text !== ')') i++;
      if (i === tokens.length) throw new TuonSyntaxError(token, 'Expected | or ) in ' + s + '.');
      result.push(gene(token, tokens.slice(start, i++), genes));
    } else {
      result.push(atom(token));
    }

    const last = tokens[i - 1];
    if (i < tokens.length && tokens[i].column === last.column + last.text.length) {
      throw new TuonSyntaxError(tokens[i], 'Separate cells with whitespace.');
    }
  }
  return result;
}

function addLine(block, tokens) {
  const [first, second] = tokens;
  if (second?.text === '=') {
    if (block.header) throw new TuonSyntaxError(first, 'Put assignments before the table header.');
    const values = cells(tokens.slice(2), block.genes);
    if (values.length !== 1) {
      throw new TuonSyntaxError(values[1]?.token ?? second, 'Expected one value after =.');
    }
    const [value] = values;
    if (value.kind === 'echo' || value.kind === 'continue') {
      throw new TuonSyntaxError(value.token, 'Previous values and continuation markers require a table row.');
    }
    block.assignments.push({ key: first, value });
  } else if (!block.many) {
    throw new TuonSyntaxError(first, 'Expected key = value. Use ' + block.name + '[] for a table.');
  } else if (!block.header) {
    block.header = tokens;
  } else {
    const row = cells(tokens, block.genes);
    const width = block.header.length;
    if (row.length !== width) {
      throw new TuonSyntaxError(row[width]?.token ?? first, 'Expected ' + width + ' cells, got ' + row.length + '.');
    }
    block.rows.push(row);
  }
}

export function* readBlocks(source) {
  const lines = source.split(/\r\n?|\n/);
  let block;
  for (const [i, text] of lines.entries()) {
    const tokens = tokenize(text, i + 1);
    if (!tokens.length) continue;
    const [first, second, third] = tokens;
    if (!block) {
      const match = fieldName.exec(first.text);
      if (!match || second?.text !== '{' || (third && (third.text !== '}' || tokens.length > 3))) {
        throw new TuonSyntaxError(first, 'Expected a block opening such as player { or orders[] {.');
      }
      block = {
        token: first, name: match[1], many: Boolean(match[2]),
        assignments: [], header: null, rows: [], genes: new Map(),
      };
      if (!third) continue;
    } else if (first.text !== '}') {
      addLine(block, tokens);
      continue;
    } else if (second) {
      throw new TuonSyntaxError(second, 'Unexpected text after }.');
    }

    if (block.header && !block.rows.length) {
      throw new TuonSyntaxError(block.header[0], 'A table header needs at least one data row.');
    }
    yield block;
    block = undefined;
  }
  if (block) throw new TuonSyntaxError(block.token, 'Missing } for ' + block.name + '.');
}
