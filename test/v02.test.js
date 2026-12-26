import assert from 'node:assert/strict';
import test from 'node:test';
import { parse, TuonSyntaxError } from '@datboi26/tuon';

const records = (...lines) => parse(['rows[] {', ...lines, '}'].join('\n')).rows;

test('signed ranges, descending defaults, strides and singleton ranges', () => {
  const rows = records('n = $L(-2 .. 2)', 'back = $L(4..0)', 'odd = $L(1..10..2)',
    'down = $L(10..1..-2)', 'constant = $X(7..7)');
  assert.deepEqual(rows, [-2, -1, 0, 1, 2].map((n, i) =>
    ({ n, back: 4 - i, odd: 2 * i + 1, down: 10 - 2 * i, constant: 7 })));
});

test('lazy ranges align with choices and combine with independent ranges', () => {
  const rows = records('size = $S(S | L)', 'qty = $S(2..3)', 'level = $L(0..1)',
    'price tag', '$S(25..50..25) "${size} / ${qty} / ${level}"');
  assert.deepEqual(rows.map(r => [r.price, r.tag]), [
    [25, 'S / 2 / 0'], [25, 'S / 2 / 1'], [50, 'L / 3 / 0'], [50, 'L / 3 / 1'],
  ]);
  assert.deepEqual(records('name = $N("1..9" | "hi..there")'), [{ name: '1..9' }, { name: 'hi..there' }]);
});

test('range arithmetic stays exact across the safe integer endpoints', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const rows = records('v = $N(-9007199254740991..9007199254740991..9007199254740991)');
  assert.deepEqual(rows.map(r => r.v), [-max, 0, max]);
});

test('lazy ranges hit the document limit before expansion', () => {
  assert.throws(() => records('v = $A(1..1000000000)'), /maxRows/);
  assert.throws(() => records('v = $A(1..999)', 'w = $B(1..999)'), /maxRows/);
  assert.equal(parse('x[] {\nv = $N(1..5)\n}', { maxRows: 5 }).x.length, 5);
});

test('typed forward references through blocks, dotted keys and zero-based array indices', () => {
  const input = [
    'copy {', '  cost = @sword.stats.damage', '  enabled = @items[0].enabled',
    '  value = @items[0].value', '  first = @items[0].tags[1]', '  costText = "${cost}"', '}',
    'items[] {', '  enabled value tags[]', '  false   null  sharp', '  |       |     iron', '}',
    'sword {', '  stats.damage = 12', '}',
  ].join('\n');
  assert.deepEqual(parse(input).copy, { cost: 12, enabled: false, value: null, first: 'iron', costText: '12' });
});

test('record context, parent lookup, shadowing and continued VINE lists', () => {
  const [r] = records('label = "${type} ${n}"', 'n = 1',
    'type  pets[].type  pets[].label        pets[].tags[]',
    'guild cat          "${type} / ${n}"    "${type}"',
    '|     |            |                    "pet ${label}"');
  assert.deepEqual(r, {
    label: 'guild 1', n: 1, type: 'guild',
    pets: [{ type: 'cat', label: 'cat / 1', tags: ['cat', 'pet cat / 1'] }],
  });
});

test('ECHO uses the original referenced or interpolated value, including arithmetic', () => {
  const rows = records('id label price total', 'a "item ${id}" @total 10',
    'b ^ ^+3 20', 'c "${price}" ^*2 30');
  assert.deepEqual(rows, [
    { id: 'a', label: 'item a', price: 10, total: 10 },
    { id: 'b', label: 'item a', price: 13, total: 20 },
    { id: 'c', label: '26', price: 26, total: 30 },
  ]);
});

test('JSON escapes, literal placeholders and values are interpolated once', () => {
  const [r] = records('x = "$${missing}"', 'email = "@literal"', 'f = false', 'n = null',
    'text = "${x} \\\"${@email}\\\" ${f}${n} \\u263a"');
  assert.equal(r.text, '${missing} "@literal" falsenull ☺');
});

test('choices can select templates that read a later field', () => {
  const rows = records('name = $R("small ${item}" | "large ${item}")', 'item', 'tea', 'coffee');
  assert.deepEqual(rows.map(r => r.name), ['small tea', 'small coffee', 'large tea', 'large coffee']);
});

test('only own keys participate in lookup, even for unusual field names', () => {
  const [r] = records('__proto__.constructor = 33', 'n = @__proto__.constructor');
  assert.equal(r.n, 33);
});

const invalid = [
  ['fractional endpoint', 'x = $G(1.5..4)', /integer range/],
  ['missing endpoint', 'x = $G(1..)', /integer range/],
  ['zero step', 'x = $G(1..4..0)', /Range step/],
  ['wrong direction', 'x = $G(2..1..2)', /Range step/],
  ['unsafe endpoint', 'x = $G(0..9007199254740992)', /safe integer/],
  ['mixed options and range', 'x = $G(1..2 | 3)', /integer range/],
  ['unequal range and option lengths', 'n = $X(1..3)\nx = $X(a|b)', /requires 3 options/],
  ['empty placeholder', 'x = "${}"', /Invalid reference/],
  ['unterminated template', 'x = "${name"', /Unclosed interpolation/],
  ['inline code', 'x = "${a + b}"', /Invalid reference/],
  ['invalid segment', 'x = @a..b', /Invalid reference/],
  ['negative index', 'x = @rows[-1].x', /Invalid reference/],
  ['out-of-range index', 'x = @rows[2].x', /Unknown reference/],
  ['prototype lookup', 'x = @toString', /Unknown reference/],
  ['array properties', 'x = @rows.length', /Unknown reference/],
  ['missing name', 'x = "${missing}"', /Unknown reference/],
  ['object target', 'nested.n = 1\nx = @nested', /scalar field/],
  ['array target', 'x = "${rows}"', /scalar field/],
  ['self reference', 'x = @x', /Circular reference/],
  ['mixed cycle', 'x = @y\ny = "${z}"\nz = @x', /Circular reference/],
  ['cycle through ECHO', 'x\n@rows[1].x\n^+1', /Circular reference/],
  ['ECHO on referenced text', 'label = word\nx\n@label\n^*2', /numeric value/],
];
for (const [description, source, pattern] of invalid) {
  test('rejects ' + description, () => {
    assert.throws(() => records(source), error => {
      assert.ok(error instanceof TuonSyntaxError);
      assert.match(error.message, pattern);
      return true;
    });
  });
}

test('a missing reference reports its original line and column after expansion', () => {
  assert.throws(() => records('rank = $R(1..4)', 'id name', '1  @unknown'),
    { name: 'TuonSyntaxError', line: 4, column: 4 });
});

test('a forward reference can depend on a long ECHO chain without overflowing the stack', () => {
  const input = [
    'summary {', 'last = @rows[9999].n', '}',
    'rows[] {', 'n', '@start.n', ...Array(9999).fill('^+1'), '}',
    'start {', 'n = 1', '}',
  ].join('\n');
  assert.equal(parse(input).summary.last, 10_000);
});

test('template budget counts computed text across blocks before joining the parts', () => {
  const input = 'a {\nx = "${b.y}${b.y}"\n}\nb {\ny = "${n}${n}"\nn = 1\n}';
  assert.throws(() => parse(input, { maxTemplateChars: 5 }), /maxTemplateChars/);
  assert.equal(parse(input, { maxTemplateChars: 6 }).a.x, '1111');
  assert.throws(() => parse(input, { maxTemplateChars: 0 }), RangeError);
});
