import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { evaluate, reference, respond } from '../bench/llm-runner.js';
import { grade, questions, tasks } from '../bench/llm-tasks.js';
import { guides, tokenReport } from '../bench/tokens.js';

const cases = tasks();
const items = questions(cases, 'brief');
const get = (id, format) => items.find(q => q.task.id === id && q.format === format);

// Count bytes in tests so npm test needs neither Python nor a network connection.
const fakeCount = texts => ({ counts: { bytes: texts.map(text => Buffer.byteLength(text)) } });

test('token report counts every CSV file, both guides and the full warehouse', () => {
  const { rows, guides: costs } = tokenReport(fakeCount).reports.bytes;
  const shipping = rows.find(r => r.dataset === 'Shipping' && r.records === 12);
  assert.deepEqual(shipping.CSV, { files: 3, bytes: 946, tokens: 946 });
  assert.equal(shipping.withBrief, 564 + costs['AGENTS.md']);
  assert.equal(shipping.withBoth, shipping.withBrief + costs['TUON-for-agents.md']);
  const bins = rows.find(r => r.dataset === 'Warehouse');
  assert.deepEqual([bins.TUON.bytes, bins.JSON.bytes, bins.CSV.bytes], [107, 59171, 19581]);
});

test('all nine tasks have three independently checked reference documents', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, 9);
  const report = reference(items, fakeCount);
  assert.equal(report.mode, 'reference');
  assert.equal(report.reports.bytes.length, 27);
  for (const [i, q] of items.entries()) {
    const { input, output, total } = report.reports.bytes[i];
    assert.equal(input, Buffer.byteLength(q.prompt));
    assert.equal(output, Buffer.byteLength(q.answer));
    assert.equal(total, input + output);
    assert.ok(q.task.instruction && q.prompt.includes(q.task.instruction));
    assert.equal(q.prompt.includes(guides.brief), q.format === 'TUON');
    assert.ok(!q.prompt.includes(q.answer));
  }
  const [none] = questions(cases, 'none');
  const [both] = questions(cases, 'both');
  assert.ok(!none.prompt.includes(guides.brief));
  assert.ok(both.prompt.includes(guides.brief) && both.prompt.includes(guides.example));
});

test('unchanged answers fail every edit, including a single wrong sensor value', () => {
  for (const q of items.filter(q => q.task.before)) {
    const original = q.task.before.formats.find(f => f.name === q.format).files.join('\n');
    const score = grade(q, original);
    assert.equal(score.status, 'mismatch');
    if (q.task.id === 'signature') assert.equal(score.correct, 6);
    if (q.task.id === 'sensor') assert.equal(score.correct, 11);
  }
});

test('score types, order, extra rows and non-record settings separately', () => {
  const q = get('warehouse', 'JSON');
  const data = JSON.parse(q.answer);
  [data.bins[0], data.bins[1]] = [data.bins[1], data.bins[0]];
  data.bins[2].bay = String(data.bins[2].bay);
  data.bins.push(data.bins[3]);
  assert.deepEqual(grade(q, JSON.stringify(data)), { status: 'mismatch', correct: 9, records: 13 });
  const price = get('price', 'JSON');
  const answer = JSON.parse(price.answer);
  answer.catalog.usCents = 0;
  assert.deepEqual(grade(price, JSON.stringify(answer)), { status: 'mismatch', correct: 8, records: 8 });
  assert.equal(grade(q, 'null').correct, 0);
  assert.equal(grade(q, 'bad json').status, 'invalid');
  assert.equal(grade(get('hours', 'TUON'), 'bad syntax').status, 'invalid');
});

test('CSV accepts CRLF but rejects headers, extra tables, bad joins and discarded cells', () => {
  const q = get('signature', 'CSV');
  assert.equal(grade(q, q.answer.trimEnd().replaceAll('\n', '\r\n')).status, 'exact');
  for (const bad of [q.answer.replace('currency', 'dollars'), q.answer + '\nextra\nx\n',
    q.answer.replace('0,Tracking', '999,Tracking'), q.answer.replace('0,Tracking', '0,Tracking,extra')]) {
    assert.equal(grade(q, bad).status, 'invalid');
  }
});

test('retries include the previous output and failed trials count toward tokens per success', async () => {
  const q = get('signature', 'TUON');
  const replies = ['oops', q.answer, '', 'wrong', q.answer];
  const prompts = [];
  const report = await evaluate([q], { trials: 3, attempts: 2 }, async prompt => {
    prompts.push(prompt);
    return { text: replies.shift(), input: 100, output: 20 };
  });
  assert.equal(prompts.length, 5);
  assert.equal(prompts[0], q.prompt);
  assert.ok(prompts[1].includes('oops'));
  assert.ok(!prompts[1].includes(q.answer));
  assert.equal(prompts[2], q.prompt);
  assert.deepEqual(report.summary, [{
    kind: 'edit', format: 'TUON', trials: 3, firstPass: 1, successes: 2, retries: 2,
    correct: 24, records: 36, input: 500, output: 100, recordAccuracy: 2 / 3, tokensPerSuccess: 300,
  }]);
});

test('truncated completions fail, no successes yield null, missing usage stops the run', async () => {
  const q = get('hours', 'JSON');
  const report = await evaluate([q], {}, async () => ({ text: q.answer, input: 5, output: 30, incomplete: true }));
  assert.equal(report.summary[0].tokensPerSuccess, null);
  assert.equal(report.summary[0].output, 30);
  assert.equal(report.results[0].attempts[0].status, 'incomplete');
  await assert.rejects(evaluate([q], {}, async () => ({ text: q.answer })), /token usage/);
});

test('Responses adapter reads message text and provider usage once, including reasoning', async () => {
  const mock = async (url, req) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.deepEqual(JSON.parse(req.body), { model: 'test', input: 'prompt', max_output_tokens: 256, store: false });
    return { ok: true, json: async () => ({
      status: 'completed', model: 'test-1',
      output: [{ type: 'reasoning' }, { type: 'message', content: [
        { type: 'output_text', text: 'a' }, { type: 'output_text', text: 'b' },
      ] }],
      usage: { input_tokens: 8, output_tokens: 14, output_tokens_details: { reasoning_tokens: 12 } },
    }) };
  };
  assert.deepEqual(await respond('prompt', { model: 'test', maxOutput: 256 }, mock),
    { text: 'ab', input: 8, output: 14, incomplete: false, model: 'test-1' });
  await assert.rejects(respond('test', {}, async () => ({ ok: false, status: 429 })), /HTTP 429/);
});

const cli = ['bench/llm.js'];
const options = { encoding: 'utf8', cwd: new URL('../', import.meta.url), env: { ...process.env, OPENAI_API_KEY: '' } };

test('prompt export and offline replay check the exact input for every format', t => {
  const args = [...cli, '--prompts', '--case', 'day'];
  const run = JSON.parse(execFileSync(process.execPath, args, options));
  const answers = items.filter(q => q.task.id === 'day');
  assert.equal(run.responses.length, 3);
  run.responses.forEach((r, i) => Object.assign(r, { text: answers[i].answer, input: 50, output: 30 }));
  const dir = mkdtempSync(join(tmpdir(), 'tuon-replay-'));
  const file = join(dir, 'responses.json');
  writeFileSync(file, JSON.stringify(run));
  t.after(() => { unlinkSync(file); rmdirSync(dir); });
  const replay = [...cli, '--replay', file, '--json'];
  const report = JSON.parse(execFileSync(process.execPath, replay, options));
  assert.equal(report.mode, 'replay');
  assert.deepEqual(report.summary.map(s => s.tokensPerSuccess), [80, 80, 80]);
  run.responses.reverse();
  writeFileSync(file, JSON.stringify(run));
  assert.match(spawnSync(process.execPath, replay, options).stderr, /different prompt/);
});

test('model calls require opt-in and credentials, and malformed flags fail closed', () => {
  for (const args of [['--live', '--model', 'test'], ['--model', 'test'], ['--attempts', '3'],
    ['--case', 'missing'], ['--guide', 'missing'], ['--live', '--replay', 'file.json']]) {
    const result = spawnSync(process.execPath, [...cli, ...args], options);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.length > 0);
  }
});

test('the live CLI can replay a correction without sending a request or recording a key', t => {
  // Replace fetch in the child before loading the CLI. An incomplete first
  // response forces a retry for TUON while the other formats pass on try one.
  const mock = `
    import { tasks, questions } from './bench/llm-tasks.js';
    const items = questions(tasks().filter(t => t.id === 'signature'), 'brief');
    let calls = 0;
    globalThis.fetch = async (_, request) => {
      const prompt = JSON.parse(request.body).input;
      const { answer } = items.find(q => prompt.startsWith(q.prompt));
      const first = ++calls === 1;
      return { ok: true, json: async () => ({
        model: 'test-only', status: first ? 'incomplete' : 'completed',
        output: [{type: 'message', content: [{type: 'output_text', text: first ? '' : answer}]}],
        usage: {input_tokens: 100, output_tokens: 80}
      }) };
    };
    await import('./bench/llm.js');
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', mock, '--',
    '--case', 'signature', '--attempts', '2', '--live', '--model', 'test', '--json'],
    { ...options, env: { ...options.env, OPENAI_API_KEY: 'offline-placeholder' } });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes('offline-placeholder'));
  const report = JSON.parse(result.stdout);
  assert.equal(report.responses.length, 4);
  assert.deepEqual(report.summary.map(s => s.tokensPerSuccess), [360, 180, 180]);
  const dir = mkdtempSync(join(tmpdir(), 'tuon-mock-'));
  const file = join(dir, 'run.json');
  writeFileSync(file, result.stdout);
  t.after(() => { unlinkSync(file); rmdirSync(dir); });
  const replay = JSON.parse(execFileSync(process.execPath, [...cli, '--replay', file, '--json'], options));
  assert.deepEqual(replay, { ...report, mode: 'replay' });
});
