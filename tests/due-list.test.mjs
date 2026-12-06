import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDueTasks } from '../public/lifeos-logic.js';

const currentDate = '2026-12-06';
const sample = [
  { id: 'completed-today', due: currentDate, done: true },
  { id: 'tomorrow-a', due: '2026-12-07', done: false },
  { id: 'tomorrow-b', due: '2026-12-07', done: false },
  { id: 'overdue', due: '2026-12-05', done: false },
  { id: 'undated', due: '', done: false },
  { id: 'later', due: '2026-12-08', done: false },
];

const ids = (date) => selectDueTasks(sample, date, currentDate).map(task => task.id).sort();

test('today excludes tomorrow tasks and completed tasks', () => {
  assert.deepEqual(ids(currentDate), ['overdue', 'undated']);
});

test('today is empty when all tasks due today are complete and there are no overdue/undated tasks', () => {
  const tasks = sample.filter(task => !['overdue', 'undated'].includes(task.id));
  assert.deepEqual(selectDueTasks(tasks, currentDate, currentDate), []);
});

test('tomorrow includes overdue and tomorrow tasks but not later tasks', () => {
  assert.deepEqual(ids('2026-12-07'), ['overdue', 'tomorrow-a', 'tomorrow-b']);
});

test('past date shows only tasks scheduled on that exact date', () => {
  assert.deepEqual(ids('2026-12-05'), ['overdue']);
});

test('invalid selected dates return an empty list', () => {
  assert.deepEqual(selectDueTasks(sample, '2026-02-31', currentDate), []);
});

test('sidebar badge counts only the current Due list, not future scheduled tasks', async () => {
  const { todayDueCount } = await import('../public/lifeos-logic.js');
  assert.equal(todayDueCount(sample, currentDate), 2); // overdue + undated; tomorrow is excluded
  const allDoneToday = [
    { id: 'done-a', due: currentDate, done: true },
    { id: 'done-b', due: currentDate, done: true },
    { id: 'tomorrow-a', due: '2026-12-07', done: false },
    { id: 'tomorrow-b', due: '2026-12-07', done: false },
    { id: 'day-after', due: '2026-12-08', done: false },
  ];
  assert.equal(todayDueCount(allDoneToday, currentDate), 0);
});

test('next-day shortcuts resolve to tomorrow and the day after tomorrow', async () => {
  const { addDays } = await import('../public/lifeos-logic.js');
  assert.equal(addDays(currentDate, 1), '2026-12-07');
  assert.equal(addDays(currentDate, 2), '2026-12-08');
});


test('app wires the sidebar badge to today Due count and enables future date navigation', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../public/lifeos-app.js', import.meta.url), 'utf8');
  assert.match(app, /\$\('#task-nav-count'\)\.textContent = todayDueCount\(state\.tasks, today\(\)\)/);
  assert.match(app, /data-day="\$\{addDays\(today\(\), 1\)\}"[^>]*>Tomorrow/);
  assert.match(app, /data-day="\$\{addDays\(today\(\), 2\)\}"[^>]*>Next day/);
  assert.doesNotMatch(app, /data-day="\$\{next\}" \$\{isToday \? 'disabled' : ''\}/);
});
