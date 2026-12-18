'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  boardView, canMoveTask, dailyDate, emptyBoard, isTaskDone, moveTask, nextDailyReset,
  saveTasks, setTaskDone, starTask, taskBatch, tasksFor,
} = require('../dist/board.js');

test('starred tasks have one home and appear in Focus by reference', () => {
  const board = emptyBoard();
  saveTasks(board, { titles: ['Send proof'], destination: 'deadline' });
  const [task] = board.tasks;
  starTask(board, task.id);
  assert.deepEqual(tasksFor(board, 'focus'), [task]);
  assert.deepEqual(tasksFor(board, 'deadline'), [task]);
  assert.equal(board.tasks.length, 1);
  starTask(board, task.id);
  assert.deepEqual(tasksFor(board, 'focus'), []);
  moveTask(board, task.id, 'focus');
  assert.deepEqual(tasksFor(board, 'focus'), [task]);
  assert.equal(task.destination, 'deadline');
  assert.equal(canMoveTask(task, 'deadline'), false);
  assert.equal(canMoveTask(task, 'focus'), false);
});

test('moving a starred daily task preserves its identity, schedule and completion', () => {
  const board = emptyBoard();
  board.lists.push({ id: 'studio', title: 'Studio' });
  saveTasks(board, { titles: ['Send proof'], destination: 'deadline', daily: true, starred: true });
  const [task] = board.tasks;
  setTaskDone(task, true, '2026-12-18');
  assert.equal(moveTask(board, task.id, 'studio'), 'Studio');
  assert.equal(moveTask(board, task.id, 'absent'), undefined);
  assert.deepEqual(tasksFor(board, 'deadline'), []);
  assert.deepEqual(tasksFor(board, 'studio'), [task]);
  assert.deepEqual(tasksFor(board, 'focus'), [task]);
  assert.equal(isTaskDone(task, '2026-12-18'), true);
});

test('the All, Focus and Core 4 presets respect side-list visibility', () => {
  const board = { ...emptyBoard(), lists: [{ id: 'one' }, { id: 'two' }], hidden: ['one'] };
  const ids = (lists) => lists.map(({ id }) => id);
  let view = boardView(board);
  assert.equal(view.focusVisible, true);
  assert.deepEqual(ids(view.panels), ['deadline', 'develop', 'upkeep', 'sandbox']);
  assert.deepEqual(ids(view.sideLists), ['dump', 'two']);
  assert.deepEqual(boardView({ ...board, view: 'focus' }), { focusVisible: true, panels: [], sideLists: [] });
  view = boardView({ ...board, view: 'core' });
  assert.equal(view.focusVisible, false);
  assert.equal(view.panels.length, 4);
  assert.deepEqual(view.sideLists, []);
});

test('batch capture trims and skips blank lines, with one record per valid title', () => {
  const board = emptyBoard();
  const batch = taskBatch('  First  \r\n\r\n Second\rThird\n');
  assert.deepEqual(batch, { titles: ['First', 'Second', 'Third'], error: '' });
  assert.ok(taskBatch('Valid\n' + 'X'.repeat(201)).error);
  assert.deepEqual(taskBatch(' \n '), { titles: [], error: '' });
  saveTasks(board, { titles: batch.titles, destination: 'upkeep', daily: true });
  assert.deepEqual(tasksFor(board, 'upkeep').map(({ title }) => title), ['First', 'Second', 'Third']);
  assert.equal(new Set(board.tasks.map(({ id }) => id)).size, 3);
  assert.ok(board.tasks.every(({ daily }) => daily));
});

test('daily completion expires at six local time and an edit does not renew it', () => {
  const before = new Date(2026, 11, 18, 5, 59, 59, 999);
  const boundary = new Date(2026, 11, 18, 6);
  const after = new Date(2026, 11, 18, 6, 1);
  const board = emptyBoard();
  saveTasks(board, { titles: ['Water plants'], destination: 'upkeep', daily: true }, before);
  const [task] = board.tasks;
  assert.equal(dailyDate(before), '2026-12-17');
  assert.equal(dailyDate(boundary), '2026-12-18');
  assert.equal(dailyDate(after), '2026-12-18');
  assert.deepEqual(nextDailyReset(before), boundary);
  assert.deepEqual(nextDailyReset(boundary), new Date(2026, 11, 19, 6));

  setTaskDone(task, true, dailyDate(before));
  assert.equal(isTaskDone(task, dailyDate(before)), true);
  assert.equal(isTaskDone(task, dailyDate(boundary)), false);
  saveTasks(board, { id: task.id, titles: ['Water herbs'], destination: 'upkeep', daily: true }, after);
  assert.equal(isTaskDone(task, dailyDate(after)), false);
  setTaskDone(task, true, dailyDate(after));
  assert.equal(isTaskDone(task, dailyDate(after)), true);
  assert.equal(isTaskDone(task, '2026-12-19'), false);
});

test('the next reset is consistently six by the local clock across DST changes', () => {
  for (const [month, day] of [[2, 8], [10, 1]]) {
    const now = new Date(2026, month, day - 1, 23);
    assert.deepEqual(nextDailyReset(now), new Date(2026, month, day, 6));
    assert.equal(dailyDate(new Date(2026, month, day, 5, 59)), dailyDate(now));
  }
});
