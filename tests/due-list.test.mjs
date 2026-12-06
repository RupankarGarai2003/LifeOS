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
