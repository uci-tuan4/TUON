# TUON v0.2

TUON describes nested records, repeated values and related variants in a text
table. The parser returns ordinary JavaScript objects. The command line writes
formatted JSON. Version 0.2 adds named references, integer ranges and string
interpolation to VINE, MITO and ECHO.

## Try it

Use Node.js 20 or newer. The parser and tests have no external dependencies.
From the project root, run

```sh
node bin/tuon.js examples/armory.tuon
node bin/tuon.js examples/armory.tuon > weapons.json
npm test
npm run bench
npm run bench:edits
```

The CLI reads UTF-8 from a file or from standard input when the filename is
omitted or set to `-`. A failed conversion writes a diagnostic to stderr and
exits with a nonzero status. It produces no partial JSON.

To use the parser directly in an ES module at the project root, import `parse`.

```js
import { readFileSync } from 'node:fs';
import { parse } from './src/parse.js';

const source = readFileSync('examples/spells.tuon', 'utf8');
const { spells } = parse(source);
console.log(spells.map(spell => spell.cost)); // [6, 18, 8, 24]
```

## Business examples

Each example uses all six features. The companies, people and rates are fictional.

- **[Subscription catalog](examples/subscriptions.tuon)** generates eight plans
  across the US and Canada, two seat bundles and two tiers. Currency and base
  price follow the market. Changing `usCents` from 1200 to 1500 raises the US
  Pro price from $24 to $30 per seat per month while Canadian prices stay fixed.
  [See the plans](examples/subscriptions.json).
- **[Shipping rate card](examples/shipping.tuon)** generates twelve rates for
  two zones, three weight bands and two services. Signed delivery adds 250
  cents to the base rate. The weight fee stays separate so both amounts can
  appear on a quote. [See the rates](examples/shipping.json).
- **[Onboarding schedule](examples/onboarding.tuon)** assigns site leads to
  eight quarterly cohorts in Austin and Denver. Both sites share a checklist
  for days 1, 2 and 5. Change the opening day to shift the later tasks as well.
  [See the schedules](examples/onboarding.json).

## An armory in one file

[Armory](examples/armory.tuon) uses all six features. It creates
[18 weapons with 24 moves](examples/armory.json) from three weapon types,
two materials and three levels. Each move also has a list of tags.

```text
forge {
  maker = "North Forge"
  power.iron = 12
  power.ember = 18
}

weapons[] {
  maker = @forge.maker
  material = $M(Iron | Ember)
  level = $L(1..3)
  price = $L(100..300..100)
  name = "${material} ${kind} +${level}"

  kind    damage                                      moves[].id  moves[].cost  moves[].tags[]
  Sword   $M(@forge.power.iron | @forge.power.ember)  sweep       4             slash
  │       │                                           │           │             area
  │       │                                           guard       ^+1           block
  Dagger  ^/2                                         stab        2             pierce
  Axe     ^^*2                                        cleave      8             heavy
}
```

Try changing `power.iron` from 12 to 16. Each iron sword now deals 16 damage,
each iron dagger deals 8, and each iron axe deals 32. One edit updates nine
weapons. The ember weapons keep their original damage.

![One TUON value or ten explicit JSON and CSV values change when iron power rises from 12 to 16](bench/armory-edits.svg)

Run `npm run bench:edits` to reproduce these counts. The benchmark counts
changed values in the source files, including the forge setting. Editor
actions can be fewer if a tool updates multiple values at once.

### Named references

`@forge.power.iron` copies the number 12. A reference keeps the value's
JSON scalar type, including booleans and null. Use zero-based array indices
to select individual entries, for example `@weapons[0].moves[1].cost`.
You can use references in assignments, cells and MITO options.

The first name resolves in the current record, then its enclosing VINE
records, then the document. A local name shadows an outer one. The rest of
the path must exist on that value. Only own fields and actual array indices
are accessible. References can point forward to later columns and blocks.
Unknown names, cycles and references to entire arrays or objects are errors.

### Genetic ranges

| Input | Selected values |
| --- | --- |
| `$L(1..3)` | 1, 2, 3 |
| `$L(100..300..100)` | 100, 200, 300 |
| `$R(2..-1)` | 2, 1, 0, -1 |
| `$R(9..2..-2)` | 9, 7, 5, 3 |

Use `start..end` or `start..end..step` with safe integers. The default step
is 1 or −1 toward the endpoint. An explicit step must be nonzero and move
in that direction. Stop before passing the endpoint. A range occupies the
whole choice list and is indexed without allocating all its values.

The two `$L` ranges in Armory advance together. Level 2 always costs 200.
The independent `$M` choices pair each material with its own base damage.
Ranges and ordinary choices can share a name if their lengths match.

### String interpolation

Inside a double-quoted string, `"${material} ${kind} +${level}"` produces
names such as `"Ember Axe +3"`. Placeholders use the same path lookup as
references. The `@` inside `"${@forge.maker}"` is optional. Interpolation
always returns a string. Only field paths are allowed inside placeholders.
Substituted text is never evaluated a second time.

For literal text, write `"@forge.maker"` or escape a placeholder as
`"$${material}"`. When migrating v0.1 files, quote bare values beginning
with `@`, escape literal placeholders and quote range-like choices such as
`$V("1..3" | "4..6")`.

## A shorter example of VINE, MITO and ECHO

```text
spells[] {
    element = $E(fire | ice)

    name    cost        effects[]
    bolt    $E(6 | 8)   $E(burn | chill)
    │       │           stagger
    nova    ^*3         $E(ignite | freeze)
}
```

```json
{
  "spells": [
    { "element": "fire", "name": "bolt", "cost": 6, "effects": ["burn", "stagger"] },
    { "element": "fire", "name": "nova", "cost": 18, "effects": ["ignite"] },
    { "element": "ice", "name": "bolt", "cost": 8, "effects": ["chill", "stagger"] },
    { "element": "ice", "name": "nova", "cost": 24, "effects": ["freeze"] }
  ]
}
```

1. **MITO** selects the first option everywhere `$E` appears and runs the
   whole table. It then repeats the table with the second option.
2. **VINE** keeps the bolt open on the `│` row, adding `stagger` to its effects.
3. **ECHO** reads the last spell's cost and triples it. Each element starts
   with fresh history, so the two novas cost 18 and 24.

## Writing TUON

### Blocks and values

- `player { ... }` creates an object. `players[] { ... }` creates an array
  of objects, even when there is only one record. Empty blocks give `{}` or
  `[]` respectively. Each block name must be unique in a document.
- Put the opening brace after the name, the contents on separate lines and
  the closing brace on its own line. Empty blocks can also use `name {}`.
- Write `key = value` for an assignment. In an array, assignments apply to
  every record. An optional table follows all assignments. Its first row
  names the fields and each subsequent row must have the same number of cells.
  Spaces and tabs separate cells. Indentation, alignment and blank lines are
  cosmetic.
- Names start with an ASCII letter or underscore and can also contain digits
  and hyphens. Dots in field paths create nested objects, as in `stats.hp`.
- JSON numbers, `true`, `false` and `null` keep their types. Other bare words
  are strings. Use JSON double quotes for spaces, reserved characters, escapes
  or literal strings such as `"true"`, `"007"` and `"^"`. Numbers use JavaScript
  arithmetic. Nonfinite results and integers outside the safe range are errors.

### VINE and ECHO

**`│` keeps the current object open. `^` copies a value into a new entry.**
The ASCII pipe `|` also works as a continuation in a table.

```text
orders[] {
    buyer      lines[].item  lines[].qty  lines[].extras[]
    "Kai Li"   tea           2            mint
    │          │             │            ice
    │          bun           ^*3          butter
    ^          latte         1            "oat milk"
}
```

This produces [two orders](examples/orders.json). Replace the last buyer's
`^` with `│` to put the latte on the first order.

- `lines[].item` puts an object with an `item` field inside `lines`.
  `lines[].extras[]` appends a scalar to the current line's `extras` list.
- Every table level needs at least one scalar column. Continue all scalar
  columns at that level together. Child levels decide independently whether
  to continue or start a new record. In a scalar list column, `│` skips an append.
- `^` reads the previous logical sibling's value in the same field. `^^`
  goes back two siblings. Continuation rows do not advance the object's
  history. In a scalar list, carets count entries in that list.
- A new parent starts fresh child histories. Reading before the start of
  a history is an error.
- Append one arithmetic operation to the carets, for example `^+5`, `^-2`,
  `^^*3` or `^/2`. The previous value must be numeric. Division by zero is
  an error. ECHO and VINE markers belong in table rows.

### MITO

A choice such as `$S(small | large)` selects one value per pass. Reuse the
name to pair fields by position, as in `$S(10 | 20)` for the matching prices.
All occurrences of a name must offer the same number of options.

Different names produce every combination. In [products.tuon](examples/products.tuon),
three sizes and two colors produce six products. Names are local to the block.
The last name encountered for the first time varies fastest. An assignment-only
array emits one record per combination. A table emits its entire sequence of
records for each combination.

## Diagnostics and limits

Malformed input throws `TuonSyntaxError`, a `SyntaxError` with one-based `line`
and `column` properties. Conflicting paths, invalid continuations, mismatched
genes and invalid references fail the conversion.

The parser builds the result in memory. To bound accidental multiplication,
`parse(source, { maxRows: 100_000 })` allows 100,000 expanded input rows by
default across the document. Continuations count as rows, as does each
assignment-only record. Set `maxRows` to a positive safe integer to adjust it.
The separate `maxTemplateChars` option defaults to 16,000,000 UTF-16 code units
across computed templates. It bounds repeated interpolation before joining
the strings. Both limits apply to a single parse.

## Comparing TUON, JSON and CSV

Run `npm run bench` for UTF-8 bytes, gzip bytes, median decode time and
editing effort. The [benchmark guide](bench/README.md) explains the datasets,
CSV reconstruction and measurement method. Each edit must give the same
decoded data in all three formats, including fields that should stay unchanged.

## Example fixtures

Each TUON file has a matching JSON file. `npm test` compares the complete
parsed object with the expected data.

| Example | Demonstrates | Expected output |
| --- | --- | --- |
| [Subscriptions](examples/subscriptions.tuon) | Market prices, seat bundles and tier features | [JSON](examples/subscriptions.json) |
| [Shipping](examples/shipping.tuon) | Zone and weight bands with service surcharges | [JSON](examples/shipping.json) |
| [Onboarding](examples/onboarding.tuon) | Site leads and recurring checklists | [JSON](examples/onboarding.json) |
| [Armory](examples/armory.tuon) | All six features, with moves and tags | [JSON](examples/armory.json) |
| [Player](examples/player.tuon) | Objects and a separate inventory table | [JSON](examples/player.json) |
| [Orders](examples/orders.tuon) | Several levels of VINE | [JSON](examples/orders.json) |
| [Levels](examples/levels.tuon) | Chained ECHO calculations | [JSON](examples/levels.json) |
| [Products](examples/products.tuon) | Paired sizes and prices with independent colors | [JSON](examples/products.json) |
| [Spells](examples/spells.tuon) | All three rules together | [JSON](examples/spells.json) |
| [Rooms](examples/rooms.tuon) | Independent city and bed choices | [JSON](examples/rooms.json) |
| [Forge](examples/forge.tuon) | Two-entry lookbacks and shared effects | [JSON](examples/forge.json) |
| [Pets](examples/pets.tuon) | Local histories per team | [JSON](examples/pets.json) |
| [Sensors](examples/sensors.tuon) | Typed values and dotted columns | [JSON](examples/sensors.json) |
