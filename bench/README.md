# Comparing TUON, JSON and CSV

Run `npm run bench` from the project root for all measurements or
`npm run bench:edits` to skip the timing loop. Use `node bench/run.js --json`
for machine-readable `results` and `edits`. Add `--edits` for edit counts only.
These commands need no external packages and write no files.

## Editing effort

One edit means one stored value that differs between the original and revised
input. For example, changing `power.iron` from 12 to 16 also updates iron
swords from 12 to 16, daggers from 6 to 8, and axes from 24 to 32 at every
level. The forge setting itself counts in all three representations.

![Nine derived weapon values plus one forge setting require one TUON change and ten changes in each expanded format](armory-edits.svg)

| Change | Records | Records affected | TUON | JSON | CSV |
| --- | ---: | ---: | ---: | ---: | ---: |
| Raise iron power from 12 to 16 | 18 | 9 | 1 | 10 | 10 |
| Rename North Forge to Harbor Forge | 18 | 18 | 1 | 19 | 19 |
| Increase sweep cost from 4 to 6 | 18 | 6 | 1 | 12 | 12 |
| Raise iron power from 12 to 16 | 1,200 | 600 | 1 | 601 | 601 |
| Rename North Forge to Harbor Forge | 1,200 | 1,200 | 1 | 1,201 | 1,201 |
| Increase sweep cost from 4 to 6 | 1,200 | 400 | 1 | 800 | 800 |
| Correct one sensor reading | 1,200 | 1 | 1 | 1 | 1 |

**Records affected** counts weapons or readings. A single weapon can have
several changed values. For instance, the sweep change also raises the guard
cost from 5 to 7 on every sword. The sensor correction is a control where
there is no shared rule to edit.

The [edit runner](edits.js) starts each scenario from the original data.
It specifies the target independently, changes the TUON source and creates
the equivalent expanded JSON and CSV. All decoders must reproduce both the
original and the target, verified by deep equality. It counts changed TUON
value tokens, JSON leaves by path and CSV cells across every file. A quoted
name is one value. Spacing and JSON formatting do not affect the result.
The metric covers replacements at existing positions. It excludes insertions,
deletions and reordering.

This measures the number of values stored separately in these representations.
It does not measure keystrokes or time. A bulk replacement might rename every
forge in one action. Normalized data, spreadsheet formulas or a generator for
JSON or CSV could also reduce the number of source values someone maintains.

## One local run

These measurements used Node v24.12.0 on Windows x64. Timings depend on
the CPU, runtime, garbage collection and other activity. Each format was
decoded into the same typed objects and checked with `assert.deepStrictEqual`.
Lower values are better for all three metrics.

| Dataset | Records | Format | UTF-8 bytes | Gzip bytes | Median µs per decode |
| --- | ---: | --- | ---: | ---: | ---: |
| Armory | 18 | TUON | 765 | 331 | 67.30 |
| Armory | 18 | JSON | 3,341 | 405 | 12.53 |
| Armory | 18 | CSV | 1,450 | 539 | 15.42 |
| Armory | 1,200 | TUON | 769 | 329 | 2226.24 |
| Armory | 1,200 | JSON | 222,933 | 9,073 | 795.15 |
| Armory | 1,200 | CSV | 100,501 | 16,016 | 943.33 |
| Flat readings | 1,200 | TUON | 27,986 | 10,604 | 1245.23 |
| Flat readings | 1,200 | JSON | 65,167 | 11,948 | 244.17 |
| Flat readings | 1,200 | CSV | 27,971 | 10,575 | 304.93 |

Increasing the Armory from three levels to 200 changes only two range endpoints.
The TUON source grows by four bytes while the parser produces 1,182 more
weapons. This is useful for hand-authored families of objects. The flat
readings offer no comparable pattern. CSV is slightly smaller there.
Native JSON decoding was fastest in every case.

## How to interpret the numbers

- **UTF-8 bytes** measure the text a producer would store. All files use LF
  line endings and a final newline. JSON is compact. TUON keeps the spacing
  in [armory.tuon](../examples/armory.tuon). The readings use single spaces.
- **Gzip bytes** measure the result of compressing each file independently
  at level 9 and summing the lengths. Small files pay per-file overhead.
  Compression and decompression are outside the timing loop.
- **Median decode time** covers one complete in-memory conversion from text
  to typed objects, including TUON expansion and CSV joins. The benchmark
  warms each decoder, doubles the batch size until a batch takes about 15 ms,
  then takes the median per-decode time across 11 batches. It excludes file
  I/O, encoding, setup and output checks. Each timing is an average over a batch.

## Data and CSV assumptions

The [workloads](workloads.js) use two different data shapes.

1. **Armory** counts weapons. All three formats also preserve the forge
   settings, moves and tags. The small version matches the [checked JSON
   fixture](../examples/armory.json). The large version generates the same
   six weapon variants at 200 levels. For CSV, the decoder knows four table
   schemas in advance. The forge and weapon tables store scalar fields,
   each move row references a zero-based weapon row, and each tag row
   references a zero-based move row. All headers and foreign keys count.
2. **Flat readings** contain 1,200 deterministic measurements with a probe
   ID, timestamp, temperature and humidity. All three inputs list every
   measurement explicitly. CSV uses one table.

The CSV reader is specific to these unquoted fixtures. It knows the types
and column order and rejects inputs that would need CSV quoting at generation
time. Schema code and parser code are excluded from byte counts. These results
apply to these representations and decoders.
