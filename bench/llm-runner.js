import assert from 'node:assert/strict';
import { grade } from './llm-tasks.js';
import { tokenize } from './tokens.js';

// Offline reference lengths are for specific valid answers. They say
// nothing about whether a model would produce those answers.
export function reference(questions, count = tokenize) {
  const texts = [];
  for (const q of questions) {
    assert.equal(grade(q, q.answer).status, 'exact', q.task.id + ' / ' + q.format);
    texts.push(q.prompt, q.answer);
  }
  const { tiktoken, counts } = count(texts);
  const reports = {};
  for (const [name, tokens] of Object.entries(counts)) {
    reports[name] = questions.map(({ task, format }, i) => {
      const input = tokens[i * 2], output = tokens[i * 2 + 1];
      return { id: task.id, kind: task.kind, format, input, output, total: input + output };
    });
  }
  return { mode: 'reference', tiktoken, reports };
}

export function summary(results) {
  const groups = new Map();
  for (const result of results) {
    const { kind, format, attempts } = result;
    const key = kind + '/' + format;
    if (!groups.has(key)) {
      groups.set(key, { kind, format, trials: 0, firstPass: 0, successes: 0, retries: 0,
        correct: 0, records: 0, input: 0, output: 0 });
    }
    const row = groups.get(key);
    row.trials++;
    row.retries += attempts.length - 1;
    if (attempts[0].status === 'exact') row.firstPass++;
    const final = attempts.at(-1);
    if (final.status === 'exact') row.successes++;
    row.correct += final.correct;
    row.records += final.records;
    for (const attempt of attempts) {
      row.input += attempt.input;
      row.output += attempt.output;
    }
  }
  return Array.from(groups.values(), row => ({
    ...row, recordAccuracy: row.correct / row.records,
    tokensPerSuccess: row.successes ? (row.input + row.output) / row.successes : null,
  }));
}

// A provider sees only the prompt. Never send the grading target or
// supply a corrected value as retry feedback.
export async function evaluate(questions, { trials = 1, attempts = 1 }, complete) {
  const results = [];
  for (let trial = 1; trial <= trials; trial++) {
    for (const q of questions) {
      const history = [];
      let prompt = q.prompt;
      for (let i = 0; i < attempts; i++) {
        const { text, input, output, incomplete = false } = await complete(prompt);
        if (typeof text !== 'string' || typeof incomplete !== 'boolean' ||
            !Number.isSafeInteger(input) || input <= 0 || !Number.isSafeInteger(output) || output < 0) {
          throw new Error('Each response requires text and valid input and output token usage.');
        }
        const score = incomplete
          ? { status: 'incomplete', correct: 0, records: q.task.target.count }
          : grade(q, text);
        history.push({ ...score, input, output });
        if (score.status === 'exact') break;
        const issue = score.status === 'mismatch'
          ? 'The data did not match. Check all fields, types, values and row order.'
          : 'The document was invalid or incomplete. Check the format.';
        prompt = q.prompt + '\n\nPrevious answer:\n' + text +
          '\n\n' + issue + ' Return the complete corrected document only.';
      }
      results.push({ id: q.task.id, kind: q.task.kind, format: q.format, trial, attempts: history });
    }
  }
  return { results, summary: summary(results) };
}

export async function respond(prompt, { model, maxOutput }, request = fetch) {
  const response = await request('https://api.openai.com/v1/responses', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
    headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: prompt, max_output_tokens: maxOutput, store: false }),
  });
  if (!response.ok) throw new Error('Responses API returned HTTP ' + response.status + '. Run stopped.');
  const data = await response.json();
  if (!['completed', 'incomplete'].includes(data.status)) {
    throw new Error('Responses API did not return a completed or incomplete result.');
  }
  const text = data.output.filter(item => item.type === 'message')
    .flatMap(item => item.content).filter(part => part.type === 'output_text')
    .map(part => part.text).join('');
  return { text, input: data.usage?.input_tokens, output: data.usage?.output_tokens,
    incomplete: data.status === 'incomplete', model: data.model };
}
