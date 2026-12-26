# Comparing TUON, JSON and CSV

The benchmarks measure how much text each format stores, how long it takes to
decode that text, how many values change for a revision and how many tokens
an agent would read. The [LLM benchmark](llm.md) also grades model responses.
Each decoder must reproduce the same typed objects, including the order of
all nested lists.

The [visual guide](figures/README.md) traces two edits through the resulting
records and compares storage and editing across the three formats.

## Run the benchmarks

From the project root, use Node.js 20 or newer. Only local token counting
needs [additional tools](#input-tokens). All commands print to standard output.

| Command | Scope |
| --- | --- |
| `npm run bench:business` | Subscriptions, shipping and onboarding |
| `npm run bench` | All business cases, both armory sizes and flat readings |
| `npm run bench:edits` | All edit counts without timing |
| `npm run bench:space` | Source and gzip sizes, four warehouse encodings and the store schedule comparison |
| `npm run bench:tokens` | Input tokens for two encodings, including optional agent instructions |
| `npm run bench:llm` | Prompt and verified answer tokens for nine tasks, without calling a model |
| `npm run bench:figures` | Regenerate the SVGs and print the shipping measurements |
| `node bench/run.js --business --edits --json` | Business edits in machine-readable form |

Run `node bench/run.js --json` for machine-readable `environment`, `results`
and `edits`. The token and LLM scripts have their own JSON reports.
Use `node bench/figures.js --check` to verify the saved figures without writing
files. The figures use the same inputs and edit checks as the benchmark.

## Input tokens

Run `npm run bench:tokens` with [uv](https://docs.astral.sh/uv/) on your
path. It runs [tiktoken](https://github.com/openai/tiktoken) 0.12.0 in
isolation. Without uv, install `tiktoken==0.12.0` in a Python 3.10+ environment
available as `python3` (`python` on Windows). The first run downloads the
encoding tables. Counting stays local and requires no model or API key.

[The runner](tokens.js) checks each decoded result against the expected
objects before counting. Each file is a separate text segment. CSV totals
include all headers and child files. JSON is compact. Source texts use LF
and include their final newline. The JSON report from
`node bench/tokens.js --json` includes file counts, UTF-8 bytes and
token totals for both `o200k_base` and `cl100k_base`.

These are `o200k_base` tokens. The last two columns add the
[brief](../AGENTS.md) once (109 tokens), then the
[worked example](../TUON-for-agents.md) as well (504 more).

| Dataset | Records | TUON | JSON | CSV | TUON + brief | TUON + both |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Subscriptions | 8 | 155 | 434 | 292 | 264 | 768 |
| Shipping | 12 | 143 | 638 | 371 | 252 | 756 |
| Onboarding | 8 | 158 | 721 | 529 | 267 | 771 |
| Shipping | 400 | 144 | 20,883 | 11,304 | 253 | 757 |
| Warehouse | 1,200 | 52 | 27,605 | 14,409 | 161 | 665 |
| Store hours | 1,200 | 75 | 25,205 | 14,409 | 184 | 688 |
| Flat readings | 1,200 | 16,606 | 26,580 | 16,602 | 16,715 | 17,219 |
| Store hours | 6 | 75 | 131 | 81 | 184 | 688 |
| Store hours | 12 | 75 | 257 | 153 | 184 | 688 |
| Armory | 18 | 181 | 1,050 | 663 | 290 | 794 |
| Armory | 1,200 | 182 | 69,570 | 43,801 | 291 | 795 |

For one store, TUON uses more bytes than CSV (161 versus 131) but fewer
tokens (75 versus 81). Loading the brief changes that comparison again.
For independent sensor readings, CSV wins by four tokens before instructions.
The result depends on the tokenizer, repetition and what an agent already
knows. These counts exclude requests, replies and message framing. See the
[LLM benchmark](llm.md) to measure a complete task.

## Business results

This sample run used Node v24.12.0 on Windows x64. The examples are small,
fictional datasets. Timings vary by machine and runtime. Lower values mean
less space, shorter decode times or fewer stored values to change.

| Dataset | Records | Format | Files | UTF-8 bytes | Gzip bytes | Median µs per decode |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Subscriptions | 8 | TUON | 1 | 620 | 287 | 76.12 |
| Subscriptions | 8 | JSON | 1 | 1,525 | 286 | 5.13 |
| Subscriptions | 8 | CSV | 3 | 695 | 349 | 7.57 |
| Shipping | 12 | TUON | 1 | 564 | 288 | 55.62 |
| Shipping | 12 | JSON | 1 | 2,221 | 309 | 7.54 |
| Shipping | 12 | CSV | 3 | 946 | 366 | 7.68 |
| Onboarding | 8 | TUON | 1 | 559 | 310 | 58.72 |
| Onboarding | 8 | JSON | 1 | 2,523 | 328 | 11.87 |
| Onboarding | 8 | CSV | 4 | 1,370 | 523 | 12.47 |

**Storage.** The TUON sources were 59–78% smaller than compact JSON and
11–59% smaller than the CSV tables before compression. Gzip narrowed the
difference between TUON and JSON to 1–21 bytes per example. Compressed
subscription JSON was one byte smaller than TUON.

**Parsing.** Native JSON decoding was fastest on these inputs. TUON took
about 56–76 microseconds per document, including expansion, reference
resolution and string interpolation. These figures measure the complete
conversion to objects. They exclude disk access and writing JSON.

### Editing effort

Each row starts from the original example. An edit is a stored value that
differs in the revised input. The affected count refers to plans, rates or
cohorts. One record can contain several changed values.

| Dataset | Change | Affected records | TUON | JSON | CSV |
| --- | --- | ---: | ---: | ---: | ---: |
| Subscriptions | US base price 1200 to 1500 cents | 4 of 8 | 1 | 5 | 5 |
| Subscriptions | Rename Reports to Analytics | 8 of 8 | 2 | 8 | 8 |
| Shipping | Local base rate 550 to 600 cents | 6 of 12 | 1 | 7 | 7 |
| Shipping | Signature fee 250 to 350 cents | 6 of 12 | 1 | 6 | 6 |
| Onboarding | Move start from day 1 to day 2 | 8 of 8 | 1 | 24 | 24 |
| Onboarding | Reassign the Austin lead | 4 of 8 | 1 | 12 | 12 |

- **[Subscriptions](../examples/subscriptions.tuon)** covers two markets,
  two seat bundles and two tiers. Updating the US base price changes the
  catalog setting and four US prices. The feature name appears once per
  tier in TUON and once per plan in the expanded data.
- **[Shipping](../examples/shipping.tuon)** covers two zones, three weight
  bands and two services. Raising the local rate changes the carrier setting
  and six local rates. A signature fee change affects only signed deliveries.
- **[Onboarding](../examples/onboarding.tuon)** schedules three steps per
  cohort. Moving the opening day shifts days 1, 2 and 5 to 2, 3 and 6 across
  eight cohorts. Replacing the Austin lead changes one lead and two task
  owners in each of four cohorts. The IT step and Denver site are unchanged.

## Scaling the shipping rate card

The [shipping example](../examples/shipping.tuon) has two zones and two
services. Each additional weight band creates four rates. Extending the
weight ranges from `$W(1..3)` to `$W(1..100)` and from `$W(0..200..100)`
to `$W(0..9900..100)` adds three bytes to the TUON file.

![As rates grow from 12 to 400, TUON grows from 564 to 567 bytes. The signature fee still takes one change while JSON and CSV each grow to 200 changes.](figures/shipping-growth.svg)

The [generator](figures.js) measures each point using compact JSON, all
three CSV files and the TUON source. For the edit, it raises the signature
fee from 250 to 350 cents and checks the result against an independent
update to the expected rates. The last column gives the count for each
of the two expanded formats.

| Weight bands | Rates | TUON bytes | JSON bytes | CSV bytes | TUON edits | JSON or CSV edits |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 12 | 564 | 2,221 | 946 | 1 | 6 |
| 10 | 40 | 565 | 7,248 | 2,907 | 1 | 20 |
| 25 | 100 | 566 | 18,183 | 7,272 | 1 | 50 |
| 50 | 200 | 566 | 36,408 | 14,697 | 1 | 100 |
| 75 | 300 | 566 | 54,633 | 22,122 | 1 | 150 |
| 100 | 400 | 567 | 72,866 | 29,555 | 1 | 200 |

This is a synthetic extension of a regular rate card. Each kilogram adds
100 cents in every zone. Irregular fees would need more input. All three
decoders still produce the full set of rates in memory.

## Space efficiency

Run `npm run bench:space` or `node bench/space.js --json`. The [size benchmark](space.js)
checks each result against independently constructed records, including
their types and order. The sizes below are UTF-8 bytes on Node v24.12.0.
Gzip sizes can vary with the compression library.

| 1,200 records | TUON | JSON | CSV | TUON gzip | JSON gzip | CSV gzip |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Warehouse | 107 | 59,171 | 19,581 | 105 | 6,506 | 5,512 |
| Store hours | 163 | 70,164 | 23,375 | 135 | 3,150 | 3,009 |
| Armory | 769 | 222,933 | 100,501 | 329 | 9,073 | 16,016 |
| Flat readings | 27,986 | 65,167 | 27,971 | 10,604 | 11,948 | 10,575 |

Compare formats within a row. Each example has its own fields and level
of repetition. The warehouse describes locations only. An independently
measured inventory count for each bin would require additional data.
The [four charts](figures/README.md#space-efficiency) show the differences.

### One warehouse, four ways to write it

The [small warehouse](../examples/warehouse.tuon) has twelve bins.
Here is the entire 1,200-bin version, including the location code.

```text
bins[] {
  aisle = $A(1..20)
  bay = $B(1..10)
  shelf = $S(1..6)
  code = "A${aisle}-B${bay}-S${shelf}"
}
```

The comparison holds all 1,200 output records fixed. The first three
versions separate table cells with a single space.

| TUON source | Explicit rows | Bytes | Gzip bytes |
| --- | ---: | ---: | ---: |
| List each aisle, bay, shelf and code | 1,200 | 19,592 | 5,534 |
| Generate the codes from the three fields | 1,200 | 8,046 | 2,656 |
| Reuse one table of bays and shelves for every aisle | 60 | 326 | 225 |
| Use a range for each dimension | 0 | 107 | 105 |

### When a repeated schedule gets smaller

The [store hours](../examples/hours.tuon) table lists Monday through
Saturday once. Only the upper endpoint in `$S(1..2)` changes between
runs. The six-day pattern includes two late evenings and a shorter Saturday.
CSV lists the same six days per store with a single header.

| Stores | Records | TUON | CSV | TUON gzip | CSV gzip |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 161 | 131 | 134 | 96 |
| 2 | 12 | 161 | 239 | 134 | 116 |
| 3 | 18 | 161 | 347 | 134 | 127 |
| 4 | 24 | 161 | 455 | 134 | 141 |
| 5 | 30 | 161 | 563 | 134 | 153 |
| 6 | 36 | 161 | 671 | 134 | 163 |

For this schedule TUON first beats CSV at two stores before compression
and four after gzip. Different hours, whitespace or field names can move
both thresholds. At 200 stores the range ends in `200` and TUON takes
163 bytes.

## Other workloads

| Dataset | Records | Format | Files | UTF-8 bytes | Gzip bytes | Median µs per decode |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Armory | 18 | TUON | 1 | 765 | 331 | 80.20 |
| Armory | 18 | JSON | 1 | 3,341 | 405 | 16.70 |
| Armory | 18 | CSV | 4 | 1,450 | 539 | 18.32 |
| Armory | 1,200 | TUON | 1 | 769 | 329 | 3337.64 |
| Armory | 1,200 | JSON | 1 | 222,933 | 9,073 | 1160.86 |
| Armory | 1,200 | CSV | 4 | 100,501 | 16,016 | 1175.97 |
| Flat readings | 1,200 | TUON | 1 | 27,986 | 10,604 | 1544.50 |
| Flat readings | 1,200 | JSON | 1 | 65,167 | 11,948 | 347.73 |
| Flat readings | 1,200 | CSV | 1 | 27,971 | 10,575 | 418.94 |

The [armory](../examples/armory.tuon) repeats six weapon variants per
level. Moving from 3 to 200 levels changes two range endpoints and adds
four bytes to the TUON input. The flat case lists 1,200 deterministic
measurements individually. CSV is slightly smaller there.

| Dataset | Change | Affected records | TUON | JSON | CSV |
| --- | --- | ---: | ---: | ---: | ---: |
| Armory | Iron power 12 to 16 | 9 of 18 | 1 | 10 | 10 |
| Armory | Rename forge | 18 of 18 | 1 | 19 | 19 |
| Armory | Sweep cost 4 to 6 | 6 of 18 | 1 | 12 | 12 |
| Armory | Iron power 12 to 16 | 600 of 1,200 | 1 | 601 | 601 |
| Armory | Rename forge | 1,200 of 1,200 | 1 | 1,201 | 1,201 |
| Armory | Sweep cost 4 to 6 | 400 of 1,200 | 1 | 800 | 800 |
| Flat readings | Correct one reading | 1 of 1,200 | 1 | 1 | 1 |

![Changed values for one iron power adjustment across 18 weapons](armory-edits.svg)

One iron power change also updates swords, daggers and axes at every level.
The forge setting counts in every format. Raising the sweep cost also raises
the guard cost on every sword. The individual sensor correction is a control
where all formats need one change.

## Measurement method

**Inputs.** The [workloads](workloads.js) use the checked TUON files and
their independent JSON fixtures. JSON is compact. TUON keeps the spacing
of the examples. All files use LF line endings and a final newline.
The byte counts include CSV headers, parent indices and all child tables.
Gzip uses level 9 on each file separately. The totals include the per-file
gzip overhead, which matters most on small tables.

**CSV reconstruction.** Each child row includes its parent's zero-based row
index. Numbers are converted back to numeric values, and the decoder rebuilds
nested arrays in their original order. No JSON strings are embedded in CSV
cells. The reader knows column order and types in advance. These fixtures
use unquoted fields and the generator rejects data requiring quotes.

| Dataset | CSV tables |
| --- | --- |
| Warehouse | Bins |
| Store hours | Hours |
| Subscriptions | Catalog, plans, features |
| Shipping | Carrier, rates, included services |
| Onboarding | Intake, cohorts, steps, tasks |
| Armory | Forge, weapons, moves, tags |
| Flat readings | Measurements |

**Timing.** The [runner](run.js) checks each decoder against its expected
output, warms it up, then doubles the batch size until a batch takes about
15 ms or reaches 65,536 decodes. It reports the median of 11 batch averages
in microseconds per document. CSV type conversion and joins are timed.
Source generation, I/O, encoding, compression and output checks are excluded.
The comparison applies to these decoders and representations.

**Counting edits.** The [edit runner](edits.js) defines each target
independently of the TUON edit. It checks the original and revised data
with deep equality in all formats. It compares TUON value tokens, JSON
scalar values by path and CSV cells across every file. A quoted name
counts as one value. Spacing and JSON indentation have no effect. The
scenarios cover replacements at existing positions and exclude insertions,
deletions and reordering.

The counts measure how many values are maintained separately. They do
not predict keystrokes or labor time. Bulk replacement, spreadsheet formulas,
a different database schema or a generator can reduce manual work.
