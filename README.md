# TUON

**Tu's Undulating Object Notation** (TUON) is a plain-text format for writing
structured data. You can define a price once, reuse it across a table, and
turn the result into ordinary JSON. It works best when several records
follow the same rules.

**[Open the TUON Playground](https://uci-tuan4.github.io/TUON/)** ·
[Explore the benchmarks](bench/figures/README.md)

Try the six-line warehouse example in your browser. Change **Aisles** from
20 to 21 and watch the output grow from 1,200 to 1,260 bins. Switch between
JSON and a table, or download the full result as compact JSON.

For example, a carrier offers two delivery zones. Signed delivery costs 250
cents more than standard delivery in either zone.

```text
rates[] {
  zone = $Z(Local | Regional)

  service   cents           includes[]
  Standard  $Z(550 | 800)   Tracking
  Signed    ^+250           Tracking
  │         │               Signature
}
```

The two `$Z` lists pair each zone with its price. The parser runs the table
once per zone. `^+250` adds 250 to the preceding price, and `│` keeps the
signed rate open to add another item to `includes`.

```json
{
  "rates": [
    { "zone": "Local", "service": "Standard", "cents": 550, "includes": ["Tracking"] },
    { "zone": "Local", "service": "Signed", "cents": 800, "includes": ["Tracking", "Signature"] },
    { "zone": "Regional", "service": "Standard", "cents": 800, "includes": ["Tracking"] },
    { "zone": "Regional", "service": "Signed", "cents": 1050, "includes": ["Tracking", "Signature"] }
  ]
}
```

## Try it

The [playground](https://uci-tuan4.github.io/TUON/) runs the same parser as
the CLI. Try adjusting [shipping rates](https://uci-tuan4.github.io/TUON/#shipping),
[subscription prices](https://uci-tuan4.github.io/TUON/#subscriptions) or
[onboarding dates](https://uci-tuan4.github.io/TUON/#onboarding). Your edits
stay in the browser until you reload the page.

Use Node.js 20 or newer. The parser, tests and benchmarks have no external
dependencies. From the project root, run

```sh
node bin/tuon.js examples/shipping.tuon
node bin/tuon.js examples/subscriptions.tuon > plans.json
npm test
```

Run `npm run playground` to serve the playground locally at
[`http://127.0.0.1:4173/`](http://127.0.0.1:4173/).
`npm run build:playground` writes the static site to `dist/`.
The [Pages workflow](.github/workflows/pages.yml) tests and publishes
that directory on pushes to `main`.

The CLI reads UTF-8 from a file or from standard input when the filename is
omitted or set to `-`. A failed conversion writes a diagnostic to stderr,
exits with a nonzero status and produces no partial JSON.

To use the parser from an ES module at the project root, import `parse`.

```js
import { readFileSync } from 'node:fs';
import { parse } from './src/parse.js';

const source = readFileSync('examples/subscriptions.tuon', 'utf8');
const { plans } = parse(source);
console.log(plans.length); // 8
console.log(plans[0].sku); // US-Core-5
```

## Business examples

These examples use fictional companies, people and rates.

![One US base price sets the monthly cost of four plans. Pro doubles the Core price for both seat bundles.](bench/figures/subscription-prices.svg)

- **[Subscription catalog](examples/subscriptions.tuon)** pairs US and Canadian
  prices with two seat bundles and two tiers. Change `usCents` from 1200 to
  1500 to raise the monthly US Pro price from 24 to 30 dollars per seat.
  Canadian prices stay fixed. [See the eight plans](examples/subscriptions.json).
- **[Shipping rate card](examples/shipping.tuon)** extends the opening
  example with three weight bands. The weight fee and base rate stay separate
  so both can appear on a quote. [See the twelve rates](examples/shipping.json).
- **[Onboarding schedule](examples/onboarding.tuon)** assigns site leads to
  quarterly cohorts in Austin and Denver. Change the first day from 1 to 2
  to move the three steps from days 1, 2 and 5 to days 2, 3 and 6 in each
  cohort. [See the eight schedules](examples/onboarding.json).

## Writing TUON

### Objects, tables and values

- `catalog { ... }` creates an object. `plans[] { ... }` creates an array
  of objects, even with only one record. Each block name must be unique.
- Put the opening brace after the name, the contents on separate lines and
  the closing brace on its own line. Empty blocks can use `catalog {}`
  and `plans[] {}`.
- Write `key = value` for an assignment. In an array, assignments apply to
  every record. An optional table follows all assignments. Its first row
  names the fields. Each subsequent row needs one cell per field.
- Spaces and tabs separate cells. Alignment and blank lines are optional.
  Names start with an ASCII letter or underscore and may also contain digits
  and hyphens. Dots in field paths create nested objects, as in `address.city`.
- JSON numbers, `true`, `false` and `null` keep their types. Other bare words
  are strings. Use JSON double quotes for spaces, reserved characters, escapes
  or literal text such as `"true"`, `"007"` and `"^"`.

### Nested records and previous values

**`│` continues the current object. `^` copies a value into a new entry.**
The ASCII pipe `|` is also a continuation marker in table rows.

```text
orders[] {
    buyer      lines[].item  lines[].qty  lines[].extras[]
    "Kai Li"   tea           2            mint
    │          │             │            ice
    │          bun           ^*3          butter
    ^          latte         1            "oat milk"
}
```

The first two rows create a single line item for tea with mint and ice.
The next row creates a new line item for six buns. The last row starts a
[second order](examples/orders.json) for the same buyer. Change that buyer's
`^` to `│` to put the latte on the first order.

- `lines[].item` creates an object inside `lines`. `lines[].extras[]` adds
  a value to the current line's list of extras.
- Each table level needs at least one scalar column. To continue an object,
  mark all its scalar columns together. Child levels can start or continue
  records independently. In a scalar list column, `│` skips an append.
- `^` reads the previous record's value in the same field. `^^` goes back two
  records. Continuation rows do not count as new records. In a list of scalar
  values, carets count entries in that list.
- Each parent and each combination of choices starts a fresh history.
  Reading before the start of that history is an error.
- Append one numeric operation, for example `^+5`, `^-2`, `^^*3` or `^/2`.
  Arithmetic uses JavaScript numbers. Division by zero, nonfinite results
  and integers outside the safe range are errors. Carets and continuation
  markers belong in table rows.

### Named choices and ranges

A choice such as `$S(small | large)` selects one value per pass. Reuse
the name to pair values by position, as in `$S(10 | 20)` for matching prices.
Every occurrence of a name must have the same number of options.

Different names produce every combination. For example,
[three sizes and two colors](examples/products.tuon) give six products.
Names are local to each block. The last new choice name varies fastest.
An array with assignments alone produces one object per combination.
A table repeats all its rows for each combination.

| Input | Selected values |
| --- | --- |
| `$L(1..3)` | 1, 2, 3 |
| `$L(100..300..100)` | 100, 200, 300 |
| `$R(2..-1)` | 2, 1, 0, -1 |
| `$R(9..2..-2)` | 9, 7, 5, 3 |

Use `start..end` or `start..end..step` with safe integers. The default step
is 1 or −1 toward the endpoint. An explicit step must be nonzero and move
in that direction. The range includes the endpoint if the sequence reaches
it exactly. A range fills a whole choice list and can share a name with an
ordinary list of the same length. Quote literal options such as `"1..3"`.

### References and strings

A reference such as `@catalog.usCents` copies a scalar value with its type.
Use zero-based array indices to select entries, as in `@plans[0].features[1]`.
References work in assignments, table cells and choice lists.

The parser looks up the first name in the current record, then its enclosing
records, then the document. A local field takes precedence over an outer
field. The rest of the path must exist on that value. Only own fields and
array indices are accessible. References may point forward to later columns
or blocks. Unknown names, cycles and references to whole arrays or objects
are errors.

Inside a quoted string, `"${market}-${tier}-${seats}"` creates a value such
as `"US-Core-5"`. Placeholders use the same lookup rules as references.
The `@` in `"${@catalog.product}"` is optional. Only paths are allowed inside
placeholders. The result is always a string and is never evaluated again.

For literal text, write `"@catalog.product"` or escape a placeholder as
`"$${market}"`.

## Diagnostics and limits

Invalid input throws `TuonSyntaxError`, a `SyntaxError` with one-based `line`
and `column` properties. The parser builds the result in memory. The optional
second argument to `parse` accepts two positive integer limits per document.

| Option | Default | What counts |
| --- | ---: | --- |
| `maxRows` | 100,000 | Expanded input rows, including continuations and assignment-only records |
| `maxTemplateChars` | 16,000,000 | UTF-16 code units across interpolated strings |

## Comparing TUON, JSON and CSV

Three ranges and a code template describe 1,200 warehouse bins in 107
bytes. [See where the savings come from](bench/figures/README.md#space-efficiency)
or run `npm run bench:space` to measure the source files before and after
gzip. The parser still builds all 1,200 records in memory.

![Twenty aisles, ten bays and six shelves generate 1,200 bin records. TUON takes 107 bytes, CSV 19,581 and compact JSON 59,171.](bench/figures/warehouse-bins.svg)

The [visual guide](bench/figures/README.md) compares
[source and gzip sizes](bench/figures/business-size.svg) and
[changes to stored values](bench/figures/business-edits.svg). It also shows
[how the shipping example scales from 12 to 400 rates](bench/figures/shipping-growth.svg).

Run `npm run bench:business` to compare file sizes, gzip sizes, median decode
times and the number of stored values changed in six business scenarios.
The [benchmark guide](bench/README.md) includes sample results and explains
how the CSV tables are joined. Each format must reproduce the same typed
data before and after every change.

Run `npm run bench` for the full suite or `npm run bench:edits` to skip timing.
For example, changing the iron setting in the [armory](examples/armory.tuon)
updates the damage of nine weapons. The [edit diagram](bench/armory-edits.svg)
shows which values each representation stores.

## More examples

Each TUON file has a matching JSON file. `npm test` compares the complete
parsed object with the expected data.

| Example | Demonstrates | Expected output |
| --- | --- | --- |
| [Warehouse](examples/warehouse.tuon) | Three ranges and a location code for each bin | [JSON](examples/warehouse.json) |
| [Store hours](examples/hours.tuon) | One weekly schedule shared by two stores | [JSON](examples/hours.json) |
| [Orders](examples/orders.tuon) | Several levels of nested records | [JSON](examples/orders.json) |
| [Products](examples/products.tuon) | Paired prices and independent colors | [JSON](examples/products.json) |
| [Rooms](examples/rooms.tuon) | Independent city and bed choices | [JSON](examples/rooms.json) |
| [Sensors](examples/sensors.tuon) | Typed values and dotted columns | [JSON](examples/sensors.json) |
| [Armory](examples/armory.tuon) | Nested moves, tags and prices across levels | [JSON](examples/armory.json) |
| [Player](examples/player.tuon) | Objects and a separate inventory table | [JSON](examples/player.json) |
| [Levels](examples/levels.tuon) | Chained calculations | [JSON](examples/levels.json) |
| [Spells](examples/spells.tuon) | Choices, lists and previous values | [JSON](examples/spells.json) |
| [Forge](examples/forge.tuon) | Two-record lookbacks and shared effects | [JSON](examples/forge.json) |
| [Pets](examples/pets.tuon) | Separate histories per team | [JSON](examples/pets.json) |
