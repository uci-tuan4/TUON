# Comparing TUON, JSON and CSV

Run `npm run bench` from the project root for a local comparison. Use
`node bench/run.js --json` for machine-readable results. Neither command
requires external packages or writes benchmark files.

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
  I/O, encoding, setup and output checks. These are batch averages, not
  individual request latencies.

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
compare these representations and decoders, not every CSV or JSON library.

For a separate measure of editing effort, change `power.iron` once in the
small Armory. Nine weapon damage values change. The [example tests](../test/examples.test.js)
verify that the other nine are untouched.
