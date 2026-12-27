import test from 'node:test';
import assert from 'node:assert/strict';
import { evalAmount, splitItems, splitEqually } from '../public/lifeos-logic.js';

test('calculator follows precedence and rejects bad input', () => {
  assert.equal(evalAmount('120+35×2'), 190);
  assert.equal(evalAmount('(1,200−200)÷4'), 250);
  for (const bad of ['', '12+', '1/0', 'alert(1)', '2(3']) assert.ok(Number.isNaN(evalAmount(bad)), bad);
});
test('comma items and equal split', () => {
  assert.deepEqual(splitItems('chicken, egg, '), ['chicken', 'egg']);
  assert.deepEqual(splitEqually(100, 3), [33.34, 33.33, 33.33]);
});
