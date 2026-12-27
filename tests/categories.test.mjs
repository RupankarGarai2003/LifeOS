import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultCategories, cleanCategories, addCategory, editCategory, deleteCategory, pickCategory, resolveCategory, mentionedCategory } from '../public/lifeos-logic.js';

const make = () => ({
  settings: { categories: defaultCategories(), monthlyBudgets: { '2026-12': { Food: 100, Other: 50 } } },
  tasks: [{ category: 'Health' }],
  transactions: [{ type: 'expense', category: 'Food' }, { type: 'expense', category: 'Health' }],
});

test('add rejects blanks and duplicates, and accepts non-Latin names', () => {
  const s = make();
  assert.ok(addCategory(s, 'expense', '  '));
  assert.ok(addCategory(s, 'expense', 'food'));
  assert.equal(addCategory(s, 'expense', 'বাজার'), '');
  assert.equal(addCategory(s, 'expense', 'ভাড়া'), '');
});

test('rename moves records and budgets, and smart add follows it', () => {
  const s = make();
  assert.equal(editCategory(s, 'expense', 'Food', 'Eating out', '🍜'), '');
  assert.equal(s.transactions[0].category, 'Eating out');
  assert.equal(s.settings.monthlyBudgets['2026-12']['Eating out'], 100);
  assert.equal(pickCategory(s.settings.categories.expense, 'expense', 'Food'), 'Eating out');
});

test('renaming one type leaves the same name in another type alone', () => {
  const s = make();
  editCategory(s, 'todo', 'Health', 'Fitness');
  assert.equal(s.tasks[0].category, 'Fitness');
  assert.equal(s.transactions[1].category, 'Health');
});

test('delete moves records and merges budgets; default is protected', () => {
  const s = make();
  assert.equal(deleteCategory(s, 'expense', 'Food', 'Other'), '');
  assert.equal(s.transactions[0].category, 'Other');
  assert.equal(s.settings.monthlyBudgets['2026-12'].Other, 150);
  assert.ok(deleteCategory(s, 'expense', 'Other'));
  assert.equal(pickCategory(s.settings.categories.expense, 'expense', 'Food'), 'Other');
});

test('custom names win over old aliases and survive reload', () => {
  const s = make();
  addCategory(s, 'expense', 'Gas');
  const list = cleanCategories(JSON.parse(JSON.stringify(s.settings.categories))).expense;
  assert.equal(resolveCategory(list, 'expense', 'Gas'), 'Gas');
  assert.equal(mentionedCategory(list, 'spent 900 on gas'), 'Gas');
});
