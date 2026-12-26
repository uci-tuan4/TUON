# LLM efficiency

How many tokens does it take to produce a **correct** document? The
[source benchmark](README.md#input-tokens) measures files alone. This one
adds a task description, format instructions, the original data for edits,
and a complete answer. It supports three ways to compare TUON, compact JSON
and CSV.

| Mode | What it measures | Requirements |
| --- | --- | --- |
| Reference (default) | Length of a prompt and one verified answer | Node.js 20+ and the [local tokenizer](README.md#input-tokens) |
| Replay | Correctness and recorded token usage from saved responses | Node.js 20+ |
| Live | Correctness, retries and usage from the OpenAI Responses API | Node.js 20+, an API key and a paid API account |

## Run locally

```sh
npm run bench:llm
npm run bench:llm -- --case signature --guide both
node bench/llm.js --guide none --json
node bench/llm.js --help
```

Reference mode verifies each answer, then counts the prompt and answer
separately with tiktoken 0.12.0. It includes the actual separators between
CSV tables and between instructions. It excludes chat framing, reasoning,
tool calls and retries. No model generates these answers. They establish
a reproducible comparison of text lengths. Accuracy and actual usage
require model responses.

The default `--guide brief` includes [AGENTS.md](../AGENTS.md) in each TUON
prompt. Use `none` to omit it or `both` to add the
[rate card example](../TUON-for-agents.md). The latter shows a related
shipping pattern, so report this choice with your results. JSON and CSV
always receive their format instructions. Each request starts fresh.

### Reference results

These totals use `o200k_base` and the brief. For example, the signature
edit uses a 319-token TUON prompt and a 143-token answer. The JSON pair
uses 697 and 638 tokens, while CSV uses 450 and 371.

| Case | Task | TUON | JSON | CSV |
| --- | --- | ---: | ---: | ---: |
| `warehouse` | Generate 12 bins, in order | 258 | 371 | 273 |
| `hours` | Generate six days for each of two stores | 300 | 366 | 293 |
| `price` | Change the US base price and both tiers | 492 | 933 | 669 |
| `feature` | Rename a feature across plans | 475 | 916 | 652 |
| `local` | Update the local rate and preserve the surcharge | 471 | 1,344 | 830 |
| `signature` | Increase the signature fee on all six signed rates | 462 | 1,335 | 821 |
| `day` | Move all onboarding steps forward one day | 494 | 1,503 | 1,139 |
| `lead` | Change the Austin lead and assigned tasks | 492 | 1,490 | 1,138 |
| `sensor` | Correct one of 12 unrelated readings | 528 | 605 | 423 |

These are small tasks so all formats can return full documents. The
[1,200-bin warehouse](README.md#input-tokens) is a separate size benchmark.
Patches, scripts, database queries and cached conversations would change
the comparison. CSV has the shortest reference pair for the store hours
and sensor cases.

## Score saved responses

Export prompts without sending them anywhere. The first command prints a
UTF-8 JSON template. Save it and fill it from the provider being evaluated.

```sh
node bench/llm.js --case signature --prompts
node bench/llm.js --replay run.json --json
```

Keep the exact prompts and their order. Set `config.model` to the model ID
and fill each response's `text`, `input` and `output` with its returned text
and reported input and output token counts. Mark truncated responses with
`"incomplete": true`. The template uses one trial and one attempt per format.
The live JSON report below is also a complete replay file, including any
corrections. Replay rejects missing usage, extra responses and prompt drift.
Treat the supplied usage as self-reported for external runs.

## Run a live evaluation

**Live mode sends prompts to OpenAI and incurs API charges.** Set
`OPENAI_API_KEY` in the environment and replace `MODEL_ID` with a model
available to your account. Keep the key out of files and command arguments.
Start with one case and inspect its prompts first.

```sh
node bench/llm.js --live --model MODEL_ID --case signature --attempts 2 --trials 1 --json
```

This example makes three to six calls. With all nine cases, the default
one trial and one attempt make 27 calls. The upper bound is three formats
times cases times trials times attempts. The runner accepts 1–20 trials
and 1–3 attempts, including the first answer. `--max-output` defaults to
4,096 tokens per call. An HTTP or usage error stops the run. Completed
requests may still incur charges.

The [runner](llm-runner.js) sends the prompt to the
[Responses API](https://developers.openai.com/api/docs/guides/text) with
`store: false` and no tools. Save the JSON output to preserve prompts, raw
responses, configuration, per-attempt scores and usage. Review captures
before sharing them. Use the same model snapshot, guide setting, trial
count and token cap for comparisons.

## How scoring works

- **Exact success** requires the complete expected object, including
  settings, scalar types, nested values and array order. Object key order
  is immaterial. The [tasks](llm-tasks.js) build generation targets from
  independent fixtures and apply the [edit definitions](edits.js) to the
  original typed data. The model never receives the answer key.
- **Record accuracy** compares final records by position. Divide total
  matching records by the sum of the larger expected or returned length
  for each trial. Missing, extra and reordered records count against the
  score. A wrong setting can fail the document even at 100% record accuracy.
- **Invalid or incomplete** outputs score zero. TUON uses the repo parser
  with limits of 1,000 expanded rows and 100,000 template characters for
  these small tasks. JSON uses `JSON.parse`. CSV uses the benchmark's
  [unquoted tables](README.md#measurement-method), one blank line between
  tables, fixed headers and zero-based joins. CSV must round-trip through
  its typed reader and writer. The grader never executes generated code.
- **First pass and corrections** are separate. A retry includes the
  original prompt, the previous answer and generic feedback about invalid
  syntax or mismatched data. A trial ends on exact success or when its
  attempt budget runs out.
- **Tokens per success** divides all reported input and output tokens,
  including failed trials and corrections, by exact successes. Zero
  successes gives `null`. Summaries group generation and edits separately
  for each format. Read this metric alongside the trial count, first-pass
  count and eventual successes. Input and output prices can differ.
