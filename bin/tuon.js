#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parse } from '../src/parse.js';

const args = process.argv.slice(2);
const [file = '-'] = args;
const usage = 'Usage: tuon [file.tuon | -]\nRead TUON from a file or stdin and write JSON to stdout.';

if (args.length === 1 && (file === '--help' || file === '-h')) {
  console.log(usage);
} else if (args.length > 1 || (file.startsWith('-') && file !== '-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const input = readFileSync(file === '-' ? 0 : file, 'utf8');
    console.log(JSON.stringify(parse(input), null, 2));
  } catch (error) {
    console.error((file === '-' ? '<stdin>' : file) + ': ' + error.message);
    process.exitCode = 1;
  }
}
