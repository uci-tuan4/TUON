// The textarea owns editing, selection, scrolling and clipboard shortcuts.
// Paint just the visible lines under it, even for thousands of JSON records.
const tokens = /"(?:[^"\\]|\\.)*"|\$[\w-]+|@[\w.[\]-]+|\^+[^\s]*|[-+]?\d+(?:\.\d+)?(?:e[+-]?\d+)?|\b(?:true|false|null)\b|[A-Za-z_][\w-]*/gi;

function token(parent, text, kind) {
  const node = document.createElement('span');
  node.className = kind;
  node.textContent = text;
  parent.append(node);
}

function colorLine(line, text, json) {
  let offset = 0;
  for (const { 0: word, index } of text.matchAll(tokens)) {
    line.append(text.slice(offset, index));
    offset = index + word.length;
    if (word[0] === '"') {
      if (json) token(line, word, text[offset] === ':' ? 'key' : 'string');
      else {
        for (const part of word.split(/(\$\{[^}]*\})/)) {
          token(line, part, part.startsWith('${') ? 'variable' : 'string');
        }
      }
    } else if (/^[$@^]/.test(word)) token(line, word, 'variable');
    else if (/^[-+\d]|^(true|false|null)$/.test(word)) token(line, word, 'num');
    else if (/^\s*(?:=|\[\]|\{)/.test(text.slice(offset))) token(line, word, 'key');
    else line.append(word);
  }
  line.append(text.slice(offset));
}

export function editor(field) {
  const wrap = field.parentElement;
  const numbers = wrap.querySelector('.numbers');
  const highlight = wrap.querySelector('.highlight');
  let lines = [];
  let badLine;

  function paint() {
    const style = getComputedStyle(field);
    const lineHeight = parseFloat(style.lineHeight);
    const padding = parseFloat(style.paddingTop);
    const first = Math.max(0, Math.floor((field.scrollTop - padding) / lineHeight));
    const last = Math.min(lines.length, first + Math.ceil(field.clientHeight / lineHeight) + 2);
    const top = padding + first * lineHeight - field.scrollTop;
    const gutter = document.createElement('div');
    const code = document.createElement('div');
    gutter.style.transform = 'translateY(' + top + 'px)';
    code.style.transform = 'translate(' + (padding - field.scrollLeft) + 'px, ' + top + 'px)';
    for (let i = first; i < last; i++) {
      const number = document.createElement('div');
      const line = document.createElement('div');
      number.textContent = i + 1;
      line.style.height = 'var(--line)';
      if (badLine === i + 1) line.className = number.className = 'bad';
      if (lines[i].length > 2000) line.textContent = lines[i];
      else colorLine(line, lines[i], field.readOnly);
      code.append(line);
      gutter.append(number);
    }
    numbers.replaceChildren(gutter);
    highlight.replaceChildren(code);
  }

  function update() {
    badLine = undefined;
    lines = field.value.split('\n');
    if (lines.at(-1) === '' && lines.length > 1) lines.pop();
    paint();
  }

  new ResizeObserver(paint).observe(field);
  field.addEventListener('scroll', paint);
  field.addEventListener('input', update);
  return {
    set(text, reset = true) {
      const { scrollLeft, scrollTop } = field;
      field.value = text;
      field.scrollTo(reset ? 0 : scrollLeft, reset ? 0 : scrollTop);
      update();
    },
    showError(line) {
      badLine = line;
      paint();
    },
    jump(column) {
      const position = lines.slice(0, badLine - 1).reduce((n, line) => n + line.length + 1, 0) + column - 1;
      field.focus();
      field.setSelectionRange(position, position + 1);
      field.scrollTop = (badLine - 1) * parseFloat(getComputedStyle(field).lineHeight) - field.clientHeight / 3;
    },
  };
}
