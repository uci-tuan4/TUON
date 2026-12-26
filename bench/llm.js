import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { questions, tasks } from './llm-tasks.js';
import { evaluate, reference, respond } from './llm-runner.js';

const available = tasks();
const help = `node bench/llm.js [--case ID] [--guide none|brief|both] [--json]
Default: count prompts and checked reference answers locally, with the brief.
--prompts          Print a JSON template for another provider.
--replay FILE      Grade a completed template or a previous live JSON report.
--live --model ID  Call the OpenAI Responses API. Requires OPENAI_API_KEY and incurs charges.
  --trials N       Independent runs per format (1–20, default 1).
  --attempts N     Attempts per trial, including corrections (1–3, default 1).
  --max-output N   Output token cap per response (16–32768, default 4096).
Cases: ` + available.map(t => t.id).join(', ');

function integer(value, min, max, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error('Invalid ' + name + '. See --help.');
  return n;
}

async function main() {
  const flag = { type: 'boolean' }, option = { type: 'string' };
  const { values: args } = parseArgs({ options: {
    help: flag, json: flag, live: flag, prompts: flag, replay: option, model: option,
    case: option, guide: option, trials: option, attempts: option, 'max-output': option,
  } });
  if (args.help) return console.log(help);
  if (args.replay !== undefined && Object.keys(args).some(k => !['replay', 'json'].includes(k))) {
    throw new Error('--replay uses the saved configuration. Only --json may accompany it.');
  }
  if (!args.live && ['model', 'trials', 'attempts', 'max-output'].some(k => k in args)) {
    throw new Error('Model options require --live. See --help.');
  }
  if (args.live && args.prompts) throw new Error('Choose either --prompts or --live.');
  if (args.live && (!args.model?.trim() || !process.env.OPENAI_API_KEY?.trim())) {
    throw new Error('--live requires an explicit --model and OPENAI_API_KEY.');
  }

  const replay = args.replay === undefined ? null
    : JSON.parse(readFileSync(args.replay, 'utf8').replace(/^\uFEFF/, ''));
  if (args.replay !== undefined && (!replay?.config || !Array.isArray(replay.responses))) {
    throw new Error('Expected a replay file with config and responses.');
  }
  const opts = replay ? replay.config : args;
  const config = {
    case: opts.case ?? 'all', guide: opts.guide ?? 'brief', model: opts.model ?? null,
    trials: integer(opts.trials ?? 1, 1, 20, 'trials'),
    attempts: integer(opts.attempts ?? 1, 1, 3, 'attempts'),
    maxOutput: integer((replay ? opts.maxOutput : args['max-output']) ?? 4096, 16, 32768, 'max-output'),
  };
  const selected = available.filter(task => config.case === 'all' || task.id === config.case);
  if (!selected.length) throw new Error('Unknown case. See --help.');
  if (!['none', 'brief', 'both'].includes(config.guide)) throw new Error('Unknown guide. See --help.');
  const items = questions(selected, config.guide);
  const print = data => console.log(JSON.stringify(data, null, 2));
  if (args.prompts) {
    return print({ config, responses: items.map(({ prompt }) => ({ prompt, text: '', input: null, output: null })) });
  }
  if (!args.live && !replay) {
    const report = reference(items);
    if (args.json) return print({ ...report, config });
    console.log('Reference texts only · no model calls · TUON guide: ' + config.guide);
    for (const [encoding, rows] of Object.entries(report.reports)) {
      console.log(encoding + ' · prompt input and verified answer output in tokens');
      console.table(rows);
    }
    return;
  }

  const responses = [];
  if (args.live) {
    console.error('Live run: up to ' + items.length * config.trials * config.attempts +
      ' calls to ' + config.model + ', capped at ' + config.maxOutput + ' output tokens each.');
  }
  const report = await evaluate(items, config, async prompt => {
    if (replay) {
      const row = replay.responses[responses.length];
      if (row?.prompt !== prompt) throw new Error('Missing or different prompt at response ' + (responses.length + 1));
      responses.push(row);
      return row;
    }
    const answer = await respond(prompt, config);
    responses.push({ prompt, ...answer });
    return answer;
  });
  if (replay && replay.responses.length !== responses.length) throw new Error('Unused replay responses.');
  const mode = replay ? 'replay' : 'live';
  if (args.json) return print({ mode, config, ...report, responses });
  console.log(mode + ' · ' + (config.model || 'external model') + ' · TUON guide: ' + config.guide);
  console.table(report.summary.map(row => ({ ...row,
    recordAccuracy: (100 * row.recordAccuracy).toFixed(1) + '%',
    tokensPerSuccess: row.tokensPerSuccess?.toFixed(1) ?? 'no successes',
  })));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
