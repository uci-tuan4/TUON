import samples from '../examples.js';
import { editor } from './editor.js';
import { adjustments, byteLength, collections, impact } from './model.js';

const $ = selector => document.querySelector(selector);
const format = value => value.toLocaleString('en-US');
const source = $('#source');
const input = editor(source);
const output = editor($('#output'));
const drafts = { ...samples };
const presets = document.querySelectorAll('[data-example]');
const controls = $('#controls');
let current;
let result;
let mode = 'json';
let problem;
let worker;
let debounce;
let timeout;
let running = false;
let announceTimer;

function notify(message) {
  $('.notice').textContent = message;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { $('.notice').textContent = ''; }, 2400);
}

function select(name) {
  current = Object.hasOwn(samples, name) ? name : 'warehouse';
  for (const button of presets) button.setAttribute('aria-pressed', button.dataset.example === current);
  input.set(drafts[current]);
  refresh(true);
}

for (const button of presets) {
  button.onclick = () => {
    const { example } = button.dataset;
    if (current !== example) location.hash = example;
  };
}
window.onhashchange = () => select(location.hash.slice(1));
$('#reset').onclick = () => {
  drafts[current] = samples[current];
  select(current);
  notify('Example restored');
};

const captions = {
  warehouse: 'Adjust ranges', shipping: 'Adjust base rates',
  subscriptions: 'Adjust seat prices', onboarding: 'Adjust schedule',
};

function adjust(field, value) {
  const { start, end } = field;
  input.set(source.value.slice(0, start) + value + source.value.slice(end), false);
  refresh();
}

function renderControls() {
  const fields = adjustments(current, source.value);
  $('.adjust').hidden = !fields.length;
  $('#adjust-title span').textContent = captions[current];
  // Keep existing inputs mounted during an edit, preserving keyboard focus.
  while (controls.childElementCount > fields.length) controls.lastElementChild.remove();
  for (const [index, field] of fields.entries()) {
    let item = controls.children[index];
    if (!item) {
      item = document.createElement('div');
      item.className = 'control';
      item.innerHTML = '<label></label><div class="stepper"><button>−</button><input type="number" inputmode="numeric"><button>+</button></div>';
      controls.append(item);
    }
    const label = item.querySelector('label');
    const [minus, number, plus] = item.querySelector('.stepper').children;
    const { label: name, value, min, step } = field;
    label.htmlFor = number.id = 'adjust-' + index;
    label.textContent = name;
    minus.setAttribute('aria-label', 'Decrease ' + name);
    plus.setAttribute('aria-label', 'Increase ' + name);
    minus.disabled = value <= min;
    plus.disabled = !Number.isSafeInteger(value + step);
    minus.onclick = () => adjust(field, Math.max(min, value - step));
    plus.onclick = () => adjust(field, value + step);
    number.min = min;
    number.value = value;
    number.oninput = () => {
      const next = number.valueAsNumber;
      if (Number.isSafeInteger(next) && next >= min) adjust(field, next);
    };
    number.onchange = () => { number.value = value; };
  }
}

function setExportEnabled(enabled) {
  $('#copy-output').disabled = $('#save').disabled = !enabled;
}

function refresh(reset = false) {
  const text = source.value;
  drafts[current] = text;
  renderControls();
  $('#tuon-size').textContent = format(byteLength(text));
  source.removeAttribute('aria-invalid');
  setExportEnabled(false);
  clearTimeout(debounce);
  clearTimeout(timeout);
  if (running) {
    worker.terminate();
    worker = null;
    running = false;
  }

  // Keep expansion off the UI thread. Cancel superseded edits, and restart
  // the worker on the next edit if a conversion ever takes too long.
  debounce = setTimeout(() => {
    if (!worker) worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const finish = data => {
      clearTimeout(timeout);
      running = false;
      if (data.error) {
        result = null;
        problem = data;
      } else {
        result = data;
        problem = null;
      }
      display(reset);
    };
    worker.onmessage = event => finish(event.data);
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      finish({ error: 'The parser could not load. Please reload the playground.' });
    };
    timeout = setTimeout(() => {
      worker.terminate();
      worker = null;
      finish({ error: 'Conversion took too long. Try a smaller range.' });
    }, 5000);
    running = true;
    worker.postMessage(text);
  }, reset ? 0 : 100);
}
source.addEventListener('input', () => refresh());

function display(reset) {
  setExportEnabled(!!result);
  $('#live').classList.toggle('invalid', !result);
  $('#live').textContent = result ? 'Live' : 'Error';
  $('#records').textContent = result ? format(result.count) : '—';
  $('#json-size').textContent = result ? format(result.bytes) : '—';
  const difference = result ? 100 * (1 - byteLength(source.value) / result.bytes) : 0;
  $('#savings').textContent = result ? Math.abs(difference).toFixed(2) + '%' : '—';
  $('#savings').classList.toggle('larger', difference < 0);
  $('#size-label').textContent = difference < 0 ? 'Source larger' : 'Space saved';
  $('.error').hidden = !!result;
  if (problem) {
    $('#impact').textContent = '';
    input.showError(problem.line);
    source.setAttribute('aria-invalid', 'true');
    $('.error p').textContent = problem.error;
    $('#go-to').hidden = !problem.line;
    $('#summary').textContent = '';
    output.set('');
  } else {
    const data = JSON.parse(result.compact);
    $('#impact').textContent = impact(samples[current], data);
    output.set(JSON.stringify(data, null, 2), reset);
    setupTable(collections(data), reset);
    $('#summary').textContent = format(result.count) + ' records, ' + format(result.bytes) + ' bytes of compact JSON';
  }
  switchView(mode);
}
$('#go-to').onclick = () => input.jump(problem.column);

const pageSize = 30;
const picker = $('.page-controls select');
let groups;
let page;
function setupTable(lists, reset) {
  groups = lists;
  const previous = picker.value;
  picker.replaceChildren(...groups.map(([key]) => new Option(key, key)));
  if (!reset && groups.some(([key]) => key === previous)) picker.value = previous;
  picker.disabled = groups.length === 1;
  if (reset) page = 0;
}

function renderTable() {
  const [, rows] = groups[picker.selectedIndex];
  page = Math.max(0, Math.min(page, Math.ceil(rows.length / pageSize) - 1));
  const start = page * pageSize;
  const slice = rows.slice(start, start + pageSize);
  const columns = [...new Set(slice.flatMap(row => Object.keys(row)))];
  const head = document.createElement('thead').insertRow();
  const body = document.createElement('tbody');
  for (const column of columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = column;
    head.append(th);
  }
  for (const record of slice) {
    const row = body.insertRow();
    for (const key of columns) {
      const cell = row.insertCell();
      const value = record[key];
      if (value && typeof value === 'object') {
        cell.className = 'nested';
        cell.textContent = JSON.stringify(value, null, 2);
      } else cell.textContent = String(value);
    }
  }
  $('table').replaceChildren(head.parentElement, body);
  $('.table-scroll').scrollTo(0, 0);
  $('#page-count').textContent = rows.length ? format(start + 1) + '–' + format(start + slice.length) + ' of ' + format(rows.length) : 'No records';
  $('#prev').disabled = !page;
  $('#next').disabled = start + pageSize >= rows.length;
}
picker.onchange = () => { page = 0; renderTable(); };
$('#prev').onclick = () => { page--; renderTable(); };
$('#next').onclick = () => { page++; renderTable(); };

function switchView(view) {
  mode = view;
  $('#json-mode').setAttribute('aria-pressed', view === 'json');
  $('#table-mode').setAttribute('aria-pressed', view === 'table');
  $('#json-view').hidden = !result || view !== 'json';
  $('#table-view').hidden = !result || view !== 'table';
  if (!$('#table-view').hidden) renderTable();
}
$('#json-mode').onclick = () => switchView('json');
$('#table-mode').onclick = () => switchView('table');

async function copy(field, name) {
  try {
    await navigator.clipboard.writeText(field.value);
    notify(name + ' copied');
  } catch {
    if (field === $('#output')) switchView('json');
    field.focus();
    field.select();
    notify('Text selected. Use your copy shortcut.');
  }
}
$('#copy-source').onclick = () => copy(source, 'TUON');
$('#copy-output').onclick = () => copy($('#output'), 'JSON');
$('#save').onclick = () => {
  const link = document.createElement('a');
  link.download = current + '.json';
  link.href = URL.createObjectURL(new Blob([result.compact], { type: 'application/json' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

for (const button of document.querySelectorAll('.maximize')) {
  const panel = button.closest('.panel');
  const name = panel.id.split('-')[0];
  button.onclick = () => {
    const expanded = panel.classList.toggle('expanded');
    button.title = (expanded ? 'Restore ' : 'Expand ') + name;
    button.setAttribute('aria-label', button.title);
    button.querySelector('use').setAttribute('href', expanded ? '#shrink' : '#expand');
    for (const sibling of document.querySelectorAll('.site-header, .examples, .panel, .metrics, footer')) {
      if (sibling !== panel) sibling.inert = expanded;
    }
    button.focus();
  };
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') $('.expanded .maximize')?.click();
});
$('#open-guide').onclick = () => $('#guide').showModal();
$('#about').onclick = () => $('#measurement').showModal();
for (const button of document.querySelectorAll('.dismiss')) button.onclick = () => button.closest('dialog').close();

function theme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('#theme').setAttribute('aria-pressed', dark);
  $('#theme').title = dark ? 'Switch to light theme' : 'Switch to dark theme';
  $('#theme use').setAttribute('href', dark ? '#sun' : '#moon');
}
try { theme(localStorage.getItem('theme') === 'dark'); } catch { theme(false); }
$('#theme').onclick = () => {
  theme(document.documentElement.dataset.theme !== 'dark');
  try { localStorage.setItem('theme', document.documentElement.dataset.theme); } catch { /* Storage is optional. */ }
};

select(location.hash.slice(1));
