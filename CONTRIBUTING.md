# Contributing to TUON

A small example is often the best contribution. If the parser surprised you,
show the input and the JSON you expected. You can also help by clarifying
the [specification](SPEC.md), testing the [playground](https://uci-tuan4.github.io/TUON/)
or measuring another dataset.

## Report a problem or propose a change

[Search existing issues](https://github.com/uci-tuan4/TUON/issues) or
[open a new issue](https://github.com/uci-tuan4/TUON/issues/new).

- For a parser bug, include the smallest failing TUON document, the expected
  JSON or diagnostic, and the actual result. Use a fenced code block to
  preserve whitespace, pipes and carets.
- Include your TUON version or commit and the output of `node --version`.
  For a playground issue, include the browser, preset and steps to reproduce.
- Use fictional or redacted data. Issues, pull requests and their attachments
  are public.
- For a language change, show the use case, the current spelling and a
  proposed spelling with its JSON result. Explain how an existing document
  could change meaning. An issue is a useful place to explore alternatives.

## Run the project

Use Node.js 20 or newer and Git. The parser and tests have no third-party
dependencies. [Local token counts](bench/README.md#input-tokens) use an
optional Python tool. Fork the repository on GitHub, then replace
`YOUR-USERNAME` with your account name.

```sh
git clone https://github.com/YOUR-USERNAME/TUON.git
cd TUON
git switch -c improve-example
npm test
node bin/tuon.js examples/orders.tuon
```

The CLI also reads from standard input. Use `node --test test/v02.test.js`
to run one test file while working.

## Where changes belong

| Area | Source | How to check it |
| --- | --- | --- |
| Tokenization, literals, ranges and blocks | `src/syntax.js` | Add a valid and an invalid case to the parser tests. |
| Field paths and nested tables | `src/layout.js`, `src/parse.js` | Check the full result, array order and where previous values reset. |
| References and interpolation | `src/references.js` | Include lookup scope, forward references or cycles as applicable. |
| Command line | `bin/tuon.js` | Check stdout, stderr and exit status in `test/cli.test.js`. |
| Language documentation | `SPEC.md`, `README.md`, `AGENTS.md`, `TUON-for-agents.md` | Run `node --test test/documentation.test.js`. |
| Browser interface | `playground/`, `scripts/playground.js` | Run `npm run playground` and `npm run build:playground`. |
| Measurements and charts | `bench/` | Follow the [benchmark guide](bench/README.md). |
| LLM tasks and scoring | `bench/llm*.js` | Run `node --test test/llm.test.js` and the [local reference benchmark](bench/llm.md). |

For a parser change, include a regression test. Assert the decoded object or
the location and kind of error. Keep the grammar and the examples consistent
with any change in behavior. The specification pairs each valid `tuon` code
block with the expected `json` block. The documentation tests run those pairs.

To add a worked example, place `name.tuon` and `name.json` in `examples/`.
Write the expected JSON independently. The example tests discover the pair
automatically. Use UTF-8 and LF line breaks for reproducible byte counts.

For a browser change, open [the local playground](http://127.0.0.1:4173/).
Restart the local server after editing its source. Check a small screen,
keyboard controls, both output views and recovery from invalid input.
The build creates `dist/` from the shared parser and benchmark presets.
Edit those sources and leave the generated site out of commits.

For a benchmark change, compare the same decoded objects and list order.
Document the data shape, which bytes or edits you counted, and the runtime
used for timings. Regenerate changed figures with `npm run bench:figures`
and verify them with `node bench/figures.js --check`.

## Send a pull request

Run `npm test` and `git diff --check`. Run the relevant checks from the table
for the parts you changed. If your change affects the installed library or
CLI, inspect `npm pack --dry-run` as well.

Push your branch to your fork and open a pull request against `main`.
Describe the problem, show the effect of the change and list the checks
you ran. Include a screenshot for a visual change when it helps. Call out
any change to existing TUON documents or their JSON output.

[GitHub Actions](.github/workflows/pages.yml) runs the tests, builds the
playground and previews the npm package contents on Node.js 20 and 24.
Only builds from `main` deploy the playground.

TUON uses the [MIT License](LICENSE). Please contribute only material you
can share under those terms.
