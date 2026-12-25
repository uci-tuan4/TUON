import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { businessWorkloads, warehouse } from '../bench/workloads.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n?/g, '\n');
const { version } = JSON.parse(read('package.json'));
const examples = Object.fromEntries([warehouse(), ...businessWorkloads()]
  .map(({ name, source }) => [name.toLowerCase(), source]));

// Only the browser code and these four examples belong in the public site.
const files = new Map([
  ['index.html', read('playground/index.html').replace('{{version}}', version)],
  ['LICENSE.txt', read('LICENSE')],
  ['examples.js', 'export default ' + JSON.stringify(examples, null, 2) + ';\n'],
  ['.nojekyll', ''],
]);
for (const path of [
  'src/parse.js', 'src/syntax.js', 'src/layout.js', 'src/references.js',
  'playground/style.css', 'playground/app.js', 'playground/editor.js',
  'playground/model.js', 'playground/worker.js', 'playground/logo.svg',
  'playground/warehouse.svg', 'playground/subscriptions.svg',
  'playground/shipping.svg', 'playground/onboarding.svg',
]) files.set(path, read(path));

if (process.argv.includes('--serve')) {
  const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.svg': 'image/svg+xml', '.txt': 'text/plain',
  };
  const server = createServer((request, response) => {
    const path = request.url.split('?')[0].slice(1) || 'index.html';
    if (!files.has(path)) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': types[extname(path)] + '; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(files.get(path));
  });
  server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
    console.log('TUON Playground running at http://127.0.0.1:' + server.address().port + '/');
  });
} else {
  const output = new URL('dist/', root);
  for (const [path, content] of files) {
    const file = new URL(path, output);
    mkdirSync(new URL('.', file), { recursive: true });
    writeFileSync(file, content);
  }
  console.log('Built TUON Playground in dist/');
}
