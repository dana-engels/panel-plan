'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserStore, decodeBoard, storageKey } = require('../dist/persistence.js');

test('a malformed saved document survives opening the board and attempted edits', () => {
  const saved = new Map([[storageKey, '{"tasks":[']]);
  const store = browserStore(() => ({
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  }));
  assert.equal(store.refresh().status, 'invalid');
  assert.equal(store.save({ tasks: [] }), 'invalid');
  assert.equal(saved.get(storageKey), '{"tasks":[');
});

test('an incomplete legacy board keeps its tasks and defaults optional fields', () => {
  const { status, board } = decodeBoard(JSON.stringify({
    tasks: [
      { id: 'legacy-focus', title: 'Priority', destination: 'focus' },
      { id: 'legacy-daily', title: 'Water plants', destination: 'daily', done: true },
      { id: 'legacy-personal', title: 'Choose a book', destination: 'personal' },
    ],
  }));
  assert.equal(status, 'ready');
  assert.deepEqual(board.tasks.map(({ destination, starred, daily }) => [destination, starred, daily]), [
    ['dump', true, false], ['dump', false, true], ['dump', false, false],
  ]);
  assert.deepEqual(board.hidden, []);
  assert.deepEqual(board.lists, []);
  assert.equal(board.view, 'all');
  assert.equal(board.tasks[1].completedDay, undefined);
});

test('reserved legacy custom lists are renamed without losing tasks, visibility or appearance', () => {
  const { status, board } = decodeBoard(JSON.stringify({
    lists: [
      { id: 'focus', title: 'Studio', description: ' Notes ', color: '#aabbcc' },
      { id: 'custom-focus-1', title: 'Existing' },
    ],
    hidden: ['focus', 'missing', 'focus'],
    tasks: [{ id: 'sketch', title: 'Sketch', destination: 'focus', due: '2026-02-30' }],
    listSettings: { deadline: { title: ' Urgent ', color: '#112233' } },
    view: 'core',
  }));
  assert.equal(status, 'ready');
  assert.deepEqual(board.lists[0], {
    id: 'custom-focus-2', title: 'Studio', description: 'Notes', color: '#aabbcc', example: false,
  });
  assert.equal(board.tasks[0].destination, 'custom-focus-2');
  assert.equal(board.tasks[0].starred, false);
  assert.equal(board.tasks[0].due, '');
  assert.deepEqual(board.hidden, ['custom-focus-2']);
  assert.equal(board.listSettings.deadline.title, 'Urgent');
  assert.equal(board.view, 'core');
});

test('recoverable tasks are shown, while an incomplete recovery locks the original', () => {
  const raw = JSON.stringify({
    tasks: [null, { id: 'task-1', title: 'Recover me', destination: 'unknown' }, { id: 'task-1', title: 'Duplicate' }],
    lists: [],
    hidden: [],
  });
  const result = decodeBoard(raw);
  assert.equal(result.status, 'invalid');
  assert.deepEqual(result.board.tasks.map(({ title, destination }) => [title, destination]), [['Recover me', 'dump']]);
  assert.equal(decodeBoard(JSON.stringify({ hidden: [] })).status, 'invalid');
  assert.equal(decodeBoard(null).status, 'missing');
});

function fakeLocalStorage(raw) {
  return {
    raw,
    failWrite: false,
    getItem() { return this.raw; },
    setItem(_, text) {
      if (this.failWrite) throw Error('Simulated quota exhaustion');
      this.raw = text;
    },
  };
}

test('a failed write keeps the active board and persists both edits when retry succeeds', () => {
  const local = fakeLocalStorage('{"tasks":[]}');
  const store = browserStore(() => local);
  const { board } = store.refresh();
  board.tasks.push({ id: 'one', title: 'First' });
  local.failWrite = true;
  assert.equal(store.save(board), 'write-failed');
  assert.equal(store.refresh(), null);
  board.tasks.push({ id: 'two', title: 'Second' });
  local.failWrite = false;
  assert.equal(store.save(board), 'ready');
  assert.deepEqual(decodeBoard(local.raw).board.tasks.map(({ title }) => title), ['First', 'Second']);
});

test('failed or stale reads never write over data from a different session', () => {
  const local = fakeLocalStorage('{"tasks":[]}');
  const store = browserStore(() => local);
  const { board } = store.refresh();
  local.raw = '{"tasks":[{"id":"other","title":"Other session"}]}';
  assert.equal(store.save(board), 'conflict');
  assert.equal(store.refresh(), null);
  assert.equal(decodeBoard(local.raw).board.tasks[0].title, 'Other session');

  const unavailable = browserStore(() => { throw Error('Storage disabled'); });
  assert.equal(unavailable.refresh().status, 'unavailable');
  assert.equal(unavailable.save(board), 'unavailable');
});
