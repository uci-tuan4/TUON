import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'tuon';

function fixture(name) {
  return readFileSync(new URL('../examples/' + name, import.meta.url), 'utf8');
}

for (const name of ['player', 'orders', 'levels', 'products', 'spells', 'rooms', 'forge', 'pets', 'sensors', 'armory']) {
  test(name + '.tuon matches the full expected JSON', () => {
    const expected = JSON.parse(fixture(name + '.json'));
    assert.deepEqual(parse(fixture(name + '.tuon')), expected);
  });
}

test('editing the iron base changes all nine iron weapons and leaves ember intact', () => {
  const source = fixture('armory.tuon');
  const before = parse(source).weapons;
  const after = parse(source.replace('iron = 12', 'iron = 16')).weapons;
  assert.deepEqual(after.slice(0, 9).map(w => w.damage), [16, 8, 32, 16, 8, 32, 16, 8, 32]);
  assert.deepEqual(after.slice(9), before.slice(9));
});

test('Forge recalculates daggers and axes for each material', () => {
  const source = fixture('forge.tuon').replace('10', '$M(6|10|18)');
  const { weapons } = parse(source);
  assert.deepEqual(weapons.map(weapon => weapon.damage), [6, 3, 12, 10, 5, 20, 18, 9, 36]);
});

test('continuing an order instead of copying its buyer changes the order count', () => {
  const source = fixture('orders.tuon').replace(/^(\s*)\^(\s+latte)/m, '$1|$2');
  const { orders } = parse(source);
  assert.equal(orders.length, 1);
  assert.deepEqual(orders[0].lines.map(line => line.item), ['tea', 'bun', 'latte']);
});

test('sharing the room gene pairs choices instead of multiplying them', () => {
  const { rooms } = parse(fixture('rooms.tuon').replaceAll('$B', '$C'));
  assert.equal(rooms.length, 2);
  assert.deepEqual(rooms.map(room => [room.city, room.bed]), [['Lima', 'single'], ['Oslo', 'double']]);
});
