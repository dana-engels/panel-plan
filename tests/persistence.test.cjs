'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserStore, decodeBoard, storageKey, backupKey } = require('../dist/persistence.js');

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
  const values = new Map([[storageKey, raw]]);
  return {
    get raw() { return this.getItem(storageKey); },
    set raw(text) { values.set(storageKey, text); },
    failWrite: false,
    failKey: null,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, text) {
      if (this.failWrite || key === this.failKey) throw Error('Simulated quota exhaustion');
      values.set(key, text);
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

test('a corrupted primary is restored explicitly from the latest successful save', () => {
  const local = fakeLocalStorage(null);
  let store = browserStore(() => local);
  assert.equal(store.refresh().status, 'missing');
  const board = { tasks: [{ id: 'safe', title: 'Saved task' }] };
  assert.equal(store.save(board), 'ready');
  const broken = '{"tasks":[';
  local.raw = broken;

  store = browserStore(() => local);
  const { status, backup } = store.refresh();
  assert.equal(status, 'invalid');
  assert.equal(local.raw, broken);
  assert.equal(store.save({ tasks: [] }), 'invalid');
  assert.equal(store.restore(backup), 'ready');
  assert.equal(local.getItem('panel-plan-v1-damaged'), broken);
  assert.deepEqual(JSON.parse(local.raw), board);
  assert.equal(store.save({ tasks: [...board.tasks, { id: 'next', title: 'After restore' }] }), 'ready');
  assert.equal(JSON.parse(local.getItem(backupKey)).tasks.length, 2);
});

test('a missing primary with a valid backup waits for restore, and restore rejects a stale primary', () => {
  const local = fakeLocalStorage(null);
  const backup = '{"tasks":[{"id":"safe","title":"Saved task"}]}';
  local.setItem(backupKey, backup);
  const store = browserStore(() => local);
  assert.equal(store.refresh().backup, backup);
  assert.equal(store.save({ tasks: [] }), 'missing-with-backup');
  local.raw = '{"tasks":[]}';
  assert.equal(store.restore(backup), 'conflict');
  assert.equal(local.raw, '{"tasks":[]}');
});

test('a failed backup write leaves the primary saved and retains the prior backup', () => {
  const local = fakeLocalStorage(null);
  const store = browserStore(() => local);
  store.refresh();
  assert.equal(store.save({ tasks: [] }), 'ready');
  local.failKey = backupKey;
  assert.equal(store.save({ tasks: [{ id: 'saved', title: 'Saved despite backup error' }] }), 'backup-failed');
  assert.equal(JSON.parse(local.raw).tasks.length, 1);
  assert.equal(local.getItem(backupKey), '{"tasks":[]}');
});

test('restore rejects a corrupted backup and preserves the primary if archival fails', () => {
  const local = fakeLocalStorage('{');
  const backup = '{"tasks":[]}';
  local.setItem(backupKey, backup);
  const store = browserStore(() => local);
  store.refresh();
  assert.equal(store.restore('{"tasks":[null]}'), 'write-failed');
  local.failKey = 'panel-plan-v1-damaged';
  assert.equal(store.restore(backup), 'write-failed');
  assert.equal(local.raw, '{');
  assert.equal(local.getItem(backupKey), backup);
});
