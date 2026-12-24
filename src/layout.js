import { fieldName, TuonSyntaxError } from './syntax.js';

function level() {
  return { fields: [], lists: [], children: [] };
}

// Compile paths once. Each [] along the way starts an independent VINE level.
// For example, lines[].item and lines[].extras[] share the same lines level.
export function layout(block) {
  const root = level();
  const paths = new Map();

  function register(key, column) {
    const parts = key.text.split('.');
    let group = root;
    let siblings = paths;
    let path = [];
    for (const [i, part] of parts.entries()) {
      const segment = fieldName.exec(part);
      if (!segment) throw new TuonSyntaxError(key, 'Invalid field path: ' + key.text);
      const [, name, many] = segment;
      if (many && column === undefined) {
        throw new TuonSyntaxError(key, 'Array fields belong in the table header.');
      }

      path.push(name);
      const last = i === parts.length - 1;
      const kind = last ? 'leaf' : many ? 'array' : 'object';
      let node = siblings.get(name);
      if (node && (last || node.kind !== kind)) {
        throw new TuonSyntaxError(key, 'Duplicate or conflicting field: ' + key.text);
      }
      if (last) {
        siblings.set(name, { kind });
        if (column !== undefined) {
          const target = many ? group.lists : group.fields;
          target.push({ path, column });
        }
        return path;
      }

      if (!node) {
        node = { kind, children: new Map() };
        siblings.set(name, node);
      }
      siblings = node.children;
      if (many) {
        if (!node.group) {
          node.group = level();
          group.children.push({ path, child: node.group, key });
        }
        group = node.group;
        path = [];
      }
    }
  }

  const assignments = block.assignments.map(({ key, value }) => ({ path: register(key), value }));
  if (block.header) {
    block.header.forEach(register);
    function validate(group, key) {
      if (!group.fields.length) {
        throw new TuonSyntaxError(key, 'Each table level needs a scalar column to identify new records.');
      }
      for (const entry of group.children) validate(entry.child, entry.key);
    }
    validate(root, block.header[0]);
  }
  return { root, assignments };
}
