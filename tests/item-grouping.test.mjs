import test from 'node:test';
import assert from 'node:assert/strict';
import { groupExpensesByItem, extractItemKeywords } from '../public/lifeos-logic.js';

test('groups repeated items and counts them', () => {
  const tx = ['Chicken', 'chicken 250g', 'Chiken', 'Chickens', 'Chicken', 'Egg', 'Food', ''].map((note, i) => ({ id: String(i), date: `2026-12-${String(i + 1).padStart(2, '0')}`, amount: 20, category: 'Food', note }));
  const g = groupExpensesByItem(tx, 'Food');
  const chicken = g.find(x => x.key === 'chicken');
  assert.equal(chicken.count, 5);
  assert.equal(chicken.total, 100);
  assert.equal(g.find(x => x.key === '').count, 2);
});
test('splits comma separated items and shares the amount', () => {
  const g = groupExpensesByItem([{ id: '1', date: '2026-12-10', amount: 25, category: 'Food', note: 'Buiskit, jhal muri' }], 'Food');
  assert.deepEqual(g.map(x => x.key).sort(), ['buiskit', 'jhal muri']);
  assert.equal(g[0].total, 12.5);
});
test('ignores numbers and category name', () => {
  assert.deepEqual(extractItemKeywords('Food 50', 'Food'), []);
});

test('multi-word notes stay separate items', () => {
  const tx = ['Chicken', 'Chicken rice', 'chicken curry', 'Chicken'].map((note, i) => ({ id: String(i), date: `2026-12-0${i + 1}`, amount: 10, category: 'Food', note }));
  const g = groupExpensesByItem(tx, 'Food');
  assert.equal(g.find(x => x.key === 'chicken').count, 2);
  assert.equal(g.find(x => x.key === 'chicken rice').count, 1);
  assert.equal(g.find(x => x.key === 'chicken curry').count, 1);
});
test('only commas split items', () => {
  assert.deepEqual(extractItemKeywords('rice and dal + egg', 'Food').map(k => k.key), ['rice and dal + egg'.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).join(' ')]);
  assert.equal(extractItemKeywords('tea, samosa', 'Food').length, 2);
});
