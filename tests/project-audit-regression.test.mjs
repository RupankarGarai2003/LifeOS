import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ensureRecurring, canonicalExpenseCategory, canonicalIncomeCategory, canonicalTodoCategory, canonicalTransactionType, isValidDateKey, selectDueTasks } from '../public/lifeos-logic.js';

const app = await readFile(new URL('../public/lifeos-app.js', import.meta.url), 'utf8');
const api = await readFile(new URL('../app/api/classify/route.ts', import.meta.url), 'utf8');
const css = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8');

test('recurring series backfills missed dates even when a later occurrence exists', () => {
  const tasks = [
    { id: 'a', seriesId: 's', due: '2026-12-04', repeat: 'Daily', done: true, title: 'Daily task' },
    { id: 'b', seriesId: 's', due: '2026-12-07', repeat: 'Daily', done: false, title: 'Daily task' },
  ];
  let n = 0;
  assert.equal(ensureRecurring(tasks, '2026-12-06', () => `new-${++n}`), true);
  assert.deepEqual(tasks.filter(t => t.seriesId === 's').map(t => t.due).sort(), [
    '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'
  ]);
  assert.equal(tasks.filter(t => t.due === '2026-12-05')[0].done, false);
  assert.equal(tasks.filter(t => t.due === '2026-12-06')[0].done, false);
});

test('an early-completed future recurring occurrence schedules the following occurrence', () => {
  const tasks = [{ id: 'a', seriesId: 's', due: '2026-12-07', repeat: 'Daily', done: true, title: 'Daily task' }];
  assert.equal(ensureRecurring(tasks, '2026-12-06', () => 'next'), true);
  assert.equal(tasks.some(t => t.due === '2026-12-08' && !t.done), true);
});

test('recurring ensure is idempotent after dates have been filled', () => {
  const tasks = [{ id: 'a', seriesId: 's', due: '2026-12-06', repeat: 'Daily', done: true, title: 'Daily task' }];
  let n = 0;
  ensureRecurring(tasks, '2026-12-06', () => `id-${++n}`);
  const count = tasks.length;
  assert.equal(ensureRecurring(tasks, '2026-12-06', () => `id-${++n}`), false);
  assert.equal(tasks.length, count);
});

test('canonical category and transaction type aliases stay consistent', () => {
  assert.equal(canonicalExpenseCategory('Transportaion'), 'Transport');
  assert.equal(canonicalExpenseCategory('Transportation'), 'Transport');
  assert.equal(canonicalExpenseCategory('Gas'), 'Essential');
  assert.equal(canonicalExpenseCategory('Grocery'), 'Groceries');
  assert.equal(canonicalIncomeCategory('Paycheck'), 'Salary');
  assert.equal(canonicalTodoCategory('Office'), 'Work');
  assert.equal(canonicalTransactionType('Debit'), 'expense');
  assert.equal(canonicalTransactionType('Credit'), 'income');
  assert.equal(canonicalTransactionType('unknown'), null);
});

test('invalid transaction dates cannot enter date-aware lists', () => {
  assert.equal(isValidDateKey('2026-02-31'), false);
  assert.deepEqual(selectDueTasks([{ due: '2026-02-31', done: false }], '2026-12-06', '2026-12-06'), []);
});

test('dynamic option labels and record IDs are HTML escaped', () => {
  assert.match(app, /\$\{esc\(optionLabel\(v\)\)\}/);
  assert.match(app, /data-id="\$\{esc\(t\.id\)\}"/);
  assert.match(app, /data-id="\$\{esc\(id\)\}"/);
});

test('Firebase cloud writes are serialized and stale auth sessions are ignored', () => {
  assert.match(app, /cloudWriteChain = cloudWriteChain\.catch\(\(\) => \{\}\)\.then\(async \(\) =>/);
  assert.match(app, /sequence === authLoadSeq && currentUser\?\.uid === user\.uid/);
  assert.match(app, /if \(!isCurrentSession\(\) \|\| s\.metadata\.hasPendingWrites\) return/);
});

test('AI expense category prompt includes Essential', () => {
  assert.match(api, /Transport, Bills, Essential, Housing/);
});

test('account cache is isolated before the UI unlocks for a different Firebase user', () => {
  const callback = app.slice(app.lastIndexOf('onAuthStateChanged(auth'));
  assert.match(callback, /if \(owner && owner !== user\.uid\) \{ state = seed\(\)/);
  assert.ok(callback.indexOf('state = seed()') < callback.indexOf('showApp(user)'));
});

test('legacy recurring tasks derive a stable series ID from their stable task ID', () => {
  assert.match(app, /seriesId: repeat !== 'None' \? String\(t\.seriesId \|\| `legacy-\$\{id\}`\) : ''/);
});


test('date navigation text shortcuts use full-width shortcut styling', () => {
  assert.match(app, /pg-arrow pg-shortcut pg-today-shortcut/);
  assert.match(css, /\.pager>\.pg-shortcut\{[^}]*min-width:max-content[^}]*white-space:nowrap/s);
  assert.match(css, /\.pager>\.pg-tab\{flex:0 0 auto/);
});


test('date navigation text shortcuts use full-width shortcut styling', () => {
  assert.match(app, /pg-arrow pg-shortcut pg-today-shortcut/);
  assert.match(css, /\.pager>\.pg-shortcut\{[^}]*min-width:max-content[^}]*white-space:nowrap/s);
  assert.match(css, /\.pager>\.pg-tab\{flex:0 0 auto/);
});
