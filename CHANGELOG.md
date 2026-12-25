# TUON release notes

## 0.2.0 — Developer preview

Tu's Undulating Object Notation turns patterns in plain text into JSON.
[Try the warehouse example](https://uci-tuan4.github.io/TUON/#warehouse)
and increase the number of aisles from 20 to 21. One edit adds 60 bins.

### Language and tooling

- Define objects and tables with nested records and scalar lists. Continue a
  record with `│` or `|` and reuse earlier values with `^`.
- Pair choices by name, combine independent choices and generate ascending
  or descending integer ranges with optional steps.
- Reference scalar values by name or array index. Interpolate them into
  quoted strings to build identifiers and labels.
- Convert a file or standard input with the CLI, or call `parse` from an ES
  module. The parser reports line and column numbers on invalid input.
- Explore warehouse bins, shipping rates, subscription plans and onboarding
  schedules in the browser. Compare the source size with compact JSON and
  download the expanded result.

### Compatibility and limits

This preview targets Node.js 20 or newer and has no runtime dependencies.
Syntax may change before 1.0. The parser expands the whole document in
memory. Its defaults allow 100,000 expanded rows and 16 million UTF-16
code units of interpolated text. The browser uses smaller limits.

The [specification](SPEC.md) defines the format. The [benchmark guide](bench/README.md)
covers source size, parsing time and editing effort. The project is
distributed under the [MIT License](LICENSE).
