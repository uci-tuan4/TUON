import assert from 'node:assert/strict';
import test from 'node:test';
import { parse, TuonSyntaxError } from '@datboi26/tuon';

test('Windows line endings, a UTF-8 BOM, tabs, blank lines and JSON escapes', () => {
  const input = [
    '\uFEFFsheet[] {', '\tlabel\tvalue', '',
    '\t"line\\n\\\"two\\\""   -4.5e2',
    '  "true"  false',
    '  "007"   null',
    '  ""      "null"',
    '  café    1.25', '}',
  ].join('\r\n');
  assert.deepEqual(parse(input).sheet, [
    { label: 'line\n"two"', value: -450 },
    { label: 'true', value: false },
    { label: '007', value: null },
    { label: '', value: 'null' },
    { label: 'café', value: 1.25 },
  ]);
});

test('empty blocks and single record arrays keep the declared shape', () => {
  assert.deepEqual(parse('one {}\ntwo[] {\n}\nthree[] {\n x=3\n}'), {
    one: {}, two: [], three: [{ x: 3 }],
  });
});

test('quoted markers stay literal inside choices and rows', () => {
  const { data } = parse([
    'data[] {',
    '  label = $L("a | b" | "x (y)")',
    '  a   b    c    d',
    '  "|" "│"  "^"  "$A(1|2)"',
    '}',
  ].join('\n'));
  assert.deepEqual(data, ['a | b', 'x (y)'].map(label => ({ label, a: '|', b: '│', c: '^', d: '$A(1|2)' })));
});

test('MITO pairs species and wings across two independent dimensions', () => {
  const { creatures } = parse([
    'creatures[] {',
    '  species = $A(bat | slime)',
    '  wings   = $A(2 | 0)',
    '  size    = $B(tiny | giant)',
    '  color   = $C(red | blue)',
    '}',
  ].join('\n'));
  const expected = [];
  for (const [species, wings] of [['bat', 2], ['slime', 0]]) {
    for (const size of ['tiny', 'giant']) {
      for (const color of ['red', 'blue']) expected.push({ species, wings, size, color });
    }
  }
  assert.deepEqual(creatures, expected);
});

test('MITO handles genes first seen in cells and scopes names to a block', () => {
  const result = parse([
    'a[] {', '  name score', '  one $X(1 | 2)', '  two ^+2', '}',
    'b[] {', '  other = $X(3 | 4 | 5)', '}',
  ].join('\n'));
  assert.deepEqual(result, {
    a: [{ name: 'one', score: 1 }, { name: 'two', score: 3 },
      { name: 'one', score: 2 }, { name: 'two', score: 4 }],
    b: [{ other: 3 }, { other: 4 }, { other: 5 }],
  });
});

test('ECHO resolves earlier calculated entries and supports longer lookbacks', () => {
  const { enemies } = parse([
    'enemies[] {',
    '  name species hp   damage loot',
    '  Bob  goblin  100  10     gold',
    '  Tim  ^       ^+20 ^      ^',
    '  Gary ^       ^    ^*2    silver',
    '  King ^       ^^*5 ^      crown',
    '  Twin ^^^     ^/4  ^-2.5  ^^^',
    '}',
  ].join('\n'));
  assert.deepEqual(enemies.map(e => [e.species, e.hp, e.damage, e.loot]), [
    ['goblin', 100, 10, 'gold'], ['goblin', 120, 10, 'gold'],
    ['goblin', 120, 20, 'silver'], ['goblin', 600, 20, 'crown'],
    ['goblin', 150, 17.5, 'gold'],
  ]);
});

test('VINE nests pets and tricks independently for each hero', () => {
  const { heroes } = parse([
    'heroes[] {',
    '  name pets[].name pets[].tricks[]',
    '  Mira Pip         sit',
    '  |    |           spin',
    '  |    Boo         haunt',
    '  |    |           float',
    '  Sol  Rex         fetch',
    '  |    |           roll',
    '}',
  ].join('\n'));
  assert.deepEqual(heroes, [
    { name: 'Mira', pets: [{ name: 'Pip', tricks: ['sit', 'spin'] }, { name: 'Boo', tricks: ['haunt', 'float'] }] },
    { name: 'Sol', pets: [{ name: 'Rex', tricks: ['fetch', 'roll'] }] },
  ]);
});

test('VINE supports multiple array levels, dotted objects and list-local ECHO', () => {
  const { worlds } = parse([
    'worlds[] {',
    '  id   map.sites[].id   map.sites[].rooms[].id   map.sites[].rooms[].values[]',
    '  one  A                10                       2',
    '  |    |                |                        ^*3',
    '  |    |                ^+1                      4',
    '  |    B                3                        8',
    '}',
  ].join('\n'));
  assert.deepEqual(worlds[0].map.sites, [
    { id: 'A', rooms: [{ id: 10, values: [2, 6] }, { id: 11, values: [4] }] },
    { id: 'B', rooms: [{ id: 3, values: [8] }] },
  ]);
});

test('siblings have independent objects and may append to separate lists', () => {
  const { entries } = parse([
    'entries[] {',
    '  meta.ok = true',
    '  name meta.rank tags[] ids[]',
    '  A    3         a      1',
    '  |    |         |      ^+1',
    '  B    ^+1       b      4',
    '}',
  ].join('\n'));
  assert.deepEqual(entries, [
    { meta: { ok: true, rank: 3 }, name: 'A', tags: ['a'], ids: [1, 2] },
    { meta: { ok: true, rank: 4 }, name: 'B', tags: ['b'], ids: [4] },
  ]);
  assert.notEqual(entries[0].meta, entries[1].meta);
});

test('keys inherited from Object.prototype are ordinary own data fields', () => {
  const doc = parse('__proto__ {\n constructor.name = test\n __proto__.ok = true\n}');
  assert.deepEqual(doc, JSON.parse('{"__proto__":{"constructor":{"name":"test"},"__proto__":{"ok":true}}}'));
  assert.equal(Object.getPrototypeOf(doc), Object.prototype);
  assert.equal(Object.hasOwn(Object.prototype, 'ok'), false);
});

test('expanded input limit includes all blocks, combinations and continuation rows', () => {
  const input = 'a {\n x = 0\n}\nb[] {\n num = $n(1|2)\n id tags[]\n A a\n | b\n}';
  assert.throws(() => parse(input, { maxRows: 4 }), /maxRows/);
  assert.equal(parse(input, { maxRows: 5 }).b.length, 2);
  const many = Array.from({ length: 40 }, (_, i) => 'a' + i + ' = $x' + i + '(1|2)');
  assert.throws(() => parse(['x[] {', ...many, '}'].join('\n')), /maxRows/);
  assert.throws(() => parse(input, { maxRows: -1 }), RangeError);
  assert.throws(() => parse(null), TypeError);
});

test('diagnostics point at the failing token in the original source', () => {
  assert.throws(() => parse('\nitems[] {\n id  cost\n foo ^\n}'), {
    name: 'TuonSyntaxError', line: 4, column: 6, message: /Line 4, column 6: \^ has no matching previous entry/,
  });
});

const invalid = [
  ['empty document', '  ', /named block/],
  ['invalid opening', 'name = X', /block opening/],
  ['unclosed block', 'x {\na = true', /Missing }/],
  ['trailing tokens', 'x {\n} extra', /Unexpected text/],
  ['duplicate block', 'x {}\nx[] {}', /Duplicate block/],
  ['duplicate column', 'x[] {\na a\n1 2\n}', /conflicting field/],
  ['conflicting assignment', 'x[] {\na = 0\na\n1\n}', /conflicting field/],
  ['scalar as object', 'x {\na = 1\na.b = 2\n}', /conflicting field/],
  ['array as object', 'x[] {\na.b a[].c\n1 2\n}', /conflicting field/],
  ['invalid path', 'x {\na..b = 1\n}', /Invalid field path/],
  ['array in assignment', 'x {\ntags[] = foo\n}', /table header/],
  ['table in object', 'x {\na b\n1 2\n}', /x\[\]/],
  ['header without rows', 'x[] {\na b\n}', /data row/],
  ['no scalar column', 'x[] {\na[]\n1\n}', /scalar column/],
  ['wrong row width', 'x[] {\na b\n1\n}', /Expected 2 cells/],
  ['assignment after header', 'x[] {\na\nb = 2\n}', /before the table/],
  ['missing value', 'x {\na =\n}', /one value/],
  ['unquoted spaces', 'x {\na = hello world\n}', /one value/],
  ['adjacent tokens', 'x[] {\na b\n"hi"4\n}', /whitespace/],
  ['unterminated string', 'x {\na = "hello\n}', /Unterminated/],
  ['bad escape', 'x {\na = "\\q"\n}', /string escape/],
  ['orphan continuation', 'x[] {\na\n│\n}', /No previous object/],
  ['partial continuation', 'x[] {\na b\n1 2\n| 3\n}', /all scalar/],
  ['continuing across parents', 'x[] {\na b[].id\n1 2\n3 |\n}', /No previous object/],
  ['no previous entry', 'x[] {\na\n^\n}', /no matching previous/],
  ['lookback too far', 'x[] {\na\n2\n^^\n}', /no matching previous/],
  ['ECHO across parents', 'x[] {\na b[].id\n1 2\n3 ^\n}', /no matching previous/],
  ['ECHO across lists', 'x[] {\na b[]\n1 2\n3 ^\n}', /no matching previous/],
  ['arithmetic on text', 'x[] {\na\n"1"\n^+2\n}', /numeric/],
  ['zero divisor', 'x[] {\na\n1\n^/0\n}', /Division by zero/],
  ['malformed arithmetic', 'x[] {\na\n1\n^+2*3\n}', /Invalid lookback/],
  ['ECHO in assignment', 'x {\na = ^\n}', /table row/],
  ['nonfinite literal', 'x {\na = 1e999\n}', /not finite/],
  ['unsafe integer result', 'x[] {\na\n9007199254740991\n^+1\n}', /safe integer/],
  ['invalid choice', 'x[] {\na = $()\n}', /named choice/],
  ['empty option', 'x[] {\na = $A(a|)\n}', /Missing option/],
  ['missing delimiter', 'x[] {\na = $A(a b)\n}', /Expected \|/],
  ['unclosed gene', 'x[] {\na = $A(a|b\n}', /Expected \|/],
  ['unquoted reserved symbol', 'x[] {\na = $A(^|b)\n}', /literal/],
  ['mismatched genes', 'x[] {\na = $A(1|2)\nb\n$A(1|2|3)\n}', /requires 2 options/],
  ['multiple variants in an object', 'x {\na = $A(1|2)\n}', /multiple combinations/],
];
for (const [reason, input, message] of invalid) {
  test('rejects ' + reason, () => {
    assert.throws(() => parse(input), error => {
      assert.ok(error instanceof TuonSyntaxError);
      assert.match(error.message, message);
      return true;
    });
  });
}
