'use strict';

const {
  panels, dump, focus, defaults, views, sideColor, localDate, dailyDate, nextDailyReset,
  isTaskDone, setTaskDone, newId, examples, emptyBoard, listAppearance, taskBatch,
  destinationLists, saveTasks, canMoveTask, tasksFor, boardView,
} = PanelPlanBoard;
const { storageKey, backupKey, browserStore, decodeBoard } = PanelPlanPersistence;

function listDetails(list, board = state) {
  return PanelPlanBoard.listDetails(list, board);
}

const byId = (id) => document.getElementById(id);
const ui = {
  workbench: byId('workbench'),
  board: byId('quadrants'),
  focus: byId('focus-list'),
  view: byId('board-view'),
  boardCount: byId('board-count'),
  sidebar: byId('sidebar'),
  sideLists: byId('side-lists'),
  lists: byId('list-menu'),
  visibility: byId('visibility-options'),
  actionDialog: byId('action-dialog'),
  clearExamples: byId('clear-examples'),
  taskDialog: byId('task-dialog'),
  taskForm: byId('task-form'),
  listDialog: byId('list-dialog'),
  listForm: byId('list-form'),
  toast: byId('toast'),
  toastText: byId('toast-text'),
  undo: byId('undo'),
};

const windowButton = byId('toggle-window');
const native = PanelPlanNative.connect(window, {
  setWindowed: (windowed) => {
    windowButton.textContent = windowed ? 'Back to Menu Bar' : 'Open in Window';
  },
  importBackup,
});
const storage = native ?? browserStore(() => window.localStorage);
let snapshot = native ? native.initial : storage.refresh();
if (native && snapshot.status === 'ready') {
  snapshot = { ...snapshot, ...decodeBoard(snapshot.text) };
}
let recovery = recoveryBoard(snapshot);
let state = snapshot.board ?? (snapshot.status === 'missing' && !recovery && !native ? examples() : emptyBoard());
let saveSequence = 0;

let editingTask = null;
let actionTaskId = null;
let editingList = null;
let undoAction;
let toastTimer;
let dailyTimer;
let taskDrag = null;
let pendingStorageRefresh = false;
let approvedDeleteCount = null;
const quickDrafts = new Map();
const expandedLists = new Set();

const storageMessages = {
  invalid: 'Saved data is damaged. The original was preserved. Export a backup to keep what is on screen.',
  'missing-with-backup': 'The saved board is missing. You can restore its last backup.',
  'backup-failed': 'Your board was saved, but its automatic backup could not be updated.',
  'restore-failed': 'The backup could not be restored. The saved board was left in place.',
  unavailable: 'Saved data could not be read. Export a backup before closing or reloading.',
  conflict: 'Saved data changed elsewhere. Export a backup before closing or reloading.',
  'write-failed': 'Changes are still on screen. Export a backup if saving continues to fail.',
};

function recoveryBoard(current) {
  if (!['invalid', 'missing'].includes(current.status)) return null;
  const backup = decodeBoard(current.backup ?? null);
  return backup.status === 'ready' ? { text: current.backup, board: backup.board } : null;
}

function showStorageStatus(status) {
  const message = storageMessages[status] ?? '';
  const banner = byId('storage-status');
  if (banner.textContent !== message) banner.textContent = message;
  banner.hidden = !message;
  byId('restore-board').hidden = !recovery;
}

function snapshotStatus() {
  return snapshot.status === 'missing' && recovery ? 'missing-with-backup' : snapshot.status;
}

async function saveState() {
  const sequence = ++saveSequence;
  const current = snapshotStatus();
  const blocked = native && ['invalid', 'unavailable', 'missing-with-backup'].includes(current);
  const status = blocked ? current : await storage.save(state);
  if (sequence === saveSequence) showStorageStatus(status);
}

function refreshBrowserState() {
  if (native) return;
  const latest = storage.refresh();
  if (!latest) return;
  snapshot = latest;
  recovery = recoveryBoard(snapshot);
  showStorageStatus(snapshotStatus());
  if (latest.status === 'ready') state = latest.board;
  if (latest.status === 'missing' && !recovery) state = examples();
}

function update(change) {
  refreshBrowserState();
  change(state);
  render();
  saveState();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function formatDate(date, long = false) {
  const [year, month, day] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: long ? 'long' : 'short', day: 'numeric',
    year: long ? 'numeric' : undefined,
  }).format(new Date(year, month - 1, day));
}

function dueMarkup(task, done) {
  if (!task.due) return '';
  const today = localDate();
  const past = task.due < today && !done;
  let label = formatDate(task.due);
  if (past) label = 'Overdue · ' + label;
  if (task.due === today) label = done ? 'Today' : 'Due today';
  if (task.due === localDate(1)) label = 'Tomorrow';
  return `<time class="due ${past ? 'past' : task.due === today && !done ? 'today' : ''}" datetime="${escapeHtml(task.due)}" title="${past ? 'Overdue · ' : 'Due '}${escapeHtml(formatDate(task.due, true))}">${escapeHtml(label)}</time>`;
}

function taskMarkup(task, done, inFocus) {
  const id = escapeHtml(task.id);
  const title = escapeHtml(task.title);
  const key = inFocus ? `focus-${id}` : id;
  const source = inFocus && [dump, ...panels, ...state.lists].find((list) => list.id === task.destination);
  return `
    <li class="task ${done ? 'done' : ''}">
      <label class="task-check">
        <input type="checkbox" data-task-check="${id}" data-focus="check-${key}" aria-label="Complete ${title}" ${done ? 'checked' : ''}>
      </label>
      <div class="task-body">
        <span class="task-grab" draggable="true" data-drag-task="${id}" title="Drag to another list">
          <span class="task-title">${title}</span>
        </span>
        ${dueMarkup(task, done)}
        ${task.daily ? '<span class="task-meta" title="Resets at 6 a.m. local time">Daily</span>' : ''}
        ${source ? `<span class="task-meta">${escapeHtml(listDetails(source).title)}</span>` : ''}
      </div>
      <div class="row-actions">
        <button type="button" class="icon-button task-star" data-star-task="${id}" data-focus="star-${key}" aria-pressed="${!!task.starred}" aria-label="Focus: ${title}" title="${task.starred ? 'Remove from Focus' : 'Add to Focus'}">${task.starred ? '★' : '☆'}</button>
        <button type="button" class="icon-button more" data-edit-task="${id}" data-focus="edit-${key}" aria-label="Actions for ${title}">⋯</button>
      </div>
    </li>`;
}

function taskList(destination, emptyMessage, day) {
  const inFocus = destination === focus.id;
  const tasks = tasksFor(state, destination);
  if (!tasks.length) return `<ul class="task-list"><li class="empty-note">${emptyMessage}</li></ul>`;
  const open = tasks.filter((task) => !isTaskDone(task, day));
  const recurringDone = tasks.filter((task) => task.daily && isTaskDone(task, day));
  const done = tasks.filter((task) => !task.daily && task.done);
  return `
    <ul class="task-list">${open.map((task) => taskMarkup(task, false, inFocus)).join('')}${recurringDone.map((task) => taskMarkup(task, true, inFocus)).join('')}${!open.length && !recurringDone.length ? '<li class="empty-note">No open tasks.</li>' : ''}</ul>
    ${done.length ? `<details class="completed" data-completed="${escapeHtml(destination)}"><summary data-focus="completed-${escapeHtml(destination)}">${done.length} done</summary><ul class="task-list">${done.map((task) => taskMarkup(task, true, inFocus)).join('')}</ul></details>` : ''}`;
}

function destinationOptions(exclude = '') {
  const options = (lists) => lists.filter(({ id }) => id !== exclude).map((list) => `<option value="${escapeHtml(list.id)}">${escapeHtml(listDetails(list).title)}</option>`).join('');
  return `<optgroup label="Task board">${options(panels)}</optgroup><optgroup label="Side lists">${options([dump, ...state.lists])}</optgroup>`;
}

function listStyle(list) {
  const color = list.color ?? sideColor;
  const luminance = [1, 3, 5].reduce((sum, start, index) => {
    const channel = parseInt(color.slice(start, start + 2), 16) / 255;
    const linear = channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    return sum + linear * [.2126, .7152, .0722][index];
  }, 0);
  return `--spot:${color};--side-spot:${color};--header-ink:${luminance > .18 ? '#000000' : '#ffffff'}`;
}

function listHeading(list, headClass) {
  const id = escapeHtml(list.id);
  const title = escapeHtml(list.title);
  return `<div class="${headClass}">
    <div><h3 id="title-${id}">${title}</h3>${list.description ? `<p>${escapeHtml(list.description)}</p>` : ''}</div>
    <button type="button" class="icon-button more" data-edit-list="${id}" data-focus="list-${id}" aria-label="Edit list ${title}" title="Edit list">⋯</button>
  </div>`;
}

function panelMarkup(list, day) {
  const panel = listDetails(list);
  return `
    <section class="panel ${panel.id}" style="${listStyle(panel)}" data-drop-list="${panel.id}" aria-labelledby="title-${panel.id}">
      ${listHeading(panel, 'panel-head')}
      ${taskList(panel.id, panel.id === focus.id ? 'Star a task or drag it here.' : 'No tasks to show.', day)}
      ${panel.id === focus.id ? '' : `<button type="button" class="panel-add" data-add-task="${panel.id}" data-focus="add-${panel.id}" aria-label="Add task to ${escapeHtml(panel.title)}"><span aria-hidden="true">+</span> Add task</button>`}
    </section>`;
}

function sideMarkup(list, day) {
  const id = escapeHtml(list.id);
  const title = escapeHtml(list.title);
  const isDump = list.id === dump.id;
  return `
    <section class="side-card ${isDump ? 'dump' : ''}" style="${listStyle(list)}" data-drop-list="${id}" aria-labelledby="title-${id}">
      ${listHeading(list, 'side-head')}
      ${taskList(list.id, isDump ? 'Nothing to sort right now.' : 'No items to show.', day)}
      <form class="quick-add" data-quick-add="${id}">
        <textarea name="titles" data-task-lines rows="1" maxlength="12000" required placeholder="Add items…" aria-label="Add items to ${title}" title="Shift+Enter for another item · Enter to save" data-focus="quick-${id}"></textarea>
        <button type="submit" aria-label="Add to ${title}">+</button>
      </form>
    </section>`;
}

function render(now = new Date()) {
  endTaskDrag();
  const focusKey = document.activeElement?.dataset.focus;
  const sourceList = document.activeElement?.closest('[data-drop-list]')?.dataset.dropList;
  for (const node of document.querySelectorAll('.completed')) {
    if (node.open) expandedLists.add(node.dataset.completed);
    else expandedLists.delete(node.dataset.completed);
  }
  for (const input of ui.sideLists.querySelectorAll('.quick-add textarea')) {
    quickDrafts.set(input.dataset.focus, input.value);
  }
  const sideLists = [dump, ...state.lists].map((list) => listDetails(list));
  const projected = boardView(state);
  const tasks = state.tasks.filter((task) => panels.some((panel) => panel.id === task.destination));
  const day = dailyDate(now);
  const open = tasks.filter((task) => !isTaskDone(task, day)).length;

  ui.boardCount.textContent = `${open} open · ${tasks.length - open} done`;
  ui.view.value = state.view;
  ui.focus.hidden = !projected.focusVisible;
  ui.focus.innerHTML = projected.focusVisible ? panelMarkup(focus, day) : '';
  ui.workbench.hidden = !projected.panels.length;
  ui.clearExamples.hidden = !state.tasks.some((task) => task.example) && !state.lists.some((list) => list.example);
  ui.board.innerHTML = projected.panels.map((list) => panelMarkup(list, day)).join('');
  ui.sideLists.innerHTML = projected.sideLists.map((list) => sideMarkup(listDetails(list), day)).join('');
  for (const node of document.querySelectorAll('.completed')) node.open = expandedLists.has(node.dataset.completed);
  ui.sidebar.hidden = projected.sideLists.length === 0;
  ui.workbench.classList.toggle('lists-hidden', ui.sidebar.hidden);

  ui.visibility.innerHTML = sideLists.map((list) => {
    const id = escapeHtml(list.id);
    const count = list.id === dump.id ? state.tasks.filter((task) => task.destination === dump.id && !isTaskDone(task, day)).length : null;
    return `<label class="menu-option"><input type="checkbox" data-list-visibility="${id}" data-focus="visibility-${id}" ${state.hidden.includes(list.id) ? '' : 'checked'}> ${escapeHtml(list.title)}${count === null ? '' : ` <span class="menu-count">${count}</span>`}</label>`;
  }).join('');

  for (const input of ui.sideLists.querySelectorAll('.quick-add textarea')) {
    input.value = quickDrafts.get(input.dataset.focus) ?? '';
    sizeQuickEntry(input);
  }
  if (focusKey && !focusControl(focusKey) && sourceList) {
    if (!focusControl(`completed-${sourceList}`) && !focusControl(`list-${sourceList}`)) ui.view.focus();
  }
}

function focusControl(key) {
  const control = document.querySelector(`[data-focus="${CSS.escape(key)}"]`);
  control?.focus({ preventScroll: true });
  return control === document.activeElement;
}

function notify(message, undo) {
  clearTimeout(toastTimer);
  undoAction = undo;
  ui.toast.hidden = false;
  ui.toastText.textContent = message;
  ui.undo.hidden = !undo;
  toastTimer = setTimeout(() => {
    ui.toast.hidden = true;
    undoAction = undefined;
  }, undo ? 10000 : 4800);
}

function requireTitle(input) {
  const title = input.value.trim();
  if (!title) {
    input.setCustomValidity('Enter a title.');
    input.reportValidity();
  }
  return title;
}

function taskTitles(input, required = true) {
  const { titles, error } = taskBatch(input.value);
  const message = error || (required && !titles.length ? 'Enter at least one task.' : '');
  input.setCustomValidity(message);
  if (message) {
    input.reportValidity();
    return null;
  }
  return titles;
}

function sizeQuickEntry(input) {
  input.rows = Math.min(input.value.split('\n').length, 5);
}

function openTask(destination = dump.id, task = null) {
  editingTask = task?.id ?? null;
  const { title, titles, destination: location, due, daily: repeat, starred } = ui.taskForm.elements;
  title.disabled = !task;
  titles.disabled = !!task;
  byId('edit-title-label').hidden = !task;
  byId('add-titles-label').hidden = !!task;
  location.innerHTML = destinationOptions();
  location.value = task?.destination ?? destination;
  title.value = task?.title ?? '';
  title.setCustomValidity('');
  titles.value = '';
  titles.setCustomValidity('');
  due.value = task?.due ?? '';
  repeat.checked = !!task?.daily;
  starred.checked = task ? !!task.starred : state.view === 'focus';
  byId('task-dialog-title').textContent = task ? 'Edit task' : 'New task';
  byId('delete-task').hidden = !task;
  byId('save-task').textContent = task ? 'Save task' : 'Add task';
  ui.taskDialog.showModal();
  (task ? title : titles).focus();
}

function openList(list = null) {
  ui.lists.open = false;
  editingList = list?.id ?? null;
  ui.listForm.reset();
  const details = list ? listDetails(list) : null;
  const fields = ui.listForm.elements;
  fields.title.value = details?.title ?? '';
  fields.title.setCustomValidity('');
  fields.items.disabled = !!list;
  fields.items.setCustomValidity('');
  fields.description.value = details?.description ?? '';
  fields.color.value = details?.color ?? sideColor;
  byId('list-dialog-title').textContent = list ? 'Edit list' : 'Create a list';
  byId('list-items-label').hidden = !!list;
  byId('delete-list').hidden = !list || defaults.some(({ id }) => id === list.id);
  byId('delete-list-confirmation').hidden = true;
  approvedDeleteCount = null;
  byId('save-list').textContent = list ? 'Save list' : 'Create list';
  ui.listDialog.showModal();
}

byId('new-task').addEventListener('click', () => openTask());
byId('create-list').addEventListener('click', () => openList());
ui.view.addEventListener('change', () => {
  const view = ui.view.value;
  if (views.includes(view)) update((current) => { current.view = view; });
});

function starTask(id) {
  update((current) => PanelPlanBoard.starTask(current, id));
}

function openActions(task) {
  actionTaskId = task.id;
  byId('action-task').textContent = task.title;
  byId('move-destination').innerHTML = '<option value="">Choose a list</option>' + destinationOptions(task.destination);
  byId('move-task').disabled = true;
  ui.actionDialog.showModal();
}

function moveTask(id, destination) {
  let movedTo;
  update((current) => { movedTo = PanelPlanBoard.moveTask(current, id, destination); });
  if (movedTo) notify(`Moved to ${movedTo}.`);
}

function highlightDropList(list) {
  if (taskDrag.highlight === list) return;
  taskDrag.highlight?.classList.remove('drop-ready');
  taskDrag.highlight = list;
  list?.classList.add('drop-ready');
}

function endTaskDrag() {
  if (!taskDrag) return;
  highlightDropList(null);
  taskDrag.row.classList.remove('dragging');
  taskDrag = null;
}

function dropListAt(target) {
  const list = target.closest('[data-drop-list]');
  return list && canMoveTask(taskDrag.task, list.dataset.dropList) ? list : null;
}

document.addEventListener('dragstart', (event) => {
  const grip = event.target.closest('[data-drag-task]');
  if (!grip || !event.dataTransfer) return;
  const task = state.tasks.find(({ id }) => id === grip.dataset.dragTask);
  if (!task) return;

  endTaskDrag();
  const row = grip.closest('.task');
  taskDrag = { task, row, highlight: null };
  event.dataTransfer.setData('text/plain', task.id);
  event.dataTransfer.effectAllowed = 'move';
  row.classList.add('dragging');
});

document.addEventListener('dragover', (event) => {
  if (!taskDrag || !event.dataTransfer) return;
  const list = dropListAt(event.target);
  event.preventDefault();
  event.dataTransfer.dropEffect = list ? 'move' : 'none';
  highlightDropList(list);
});

document.addEventListener('dragleave', (event) => {
  const list = taskDrag?.highlight;
  if (!list || !list.contains(event.target)) return;
  if (!list.contains(event.relatedTarget)) highlightDropList(null);
});

document.addEventListener('drop', (event) => {
  if (!taskDrag || !event.dataTransfer) return;
  event.preventDefault();
  const list = dropListAt(event.target);
  const id = taskDrag.task.id;
  const matches = event.dataTransfer.getData('text/plain') === id;
  endTaskDrag();
  if (list && matches) moveTask(id, list.dataset.dropList);
  finishDragRefresh();
});

function finishDragRefresh() {
  if (!pendingStorageRefresh) return;
  pendingStorageRefresh = false;
  refreshBrowserState();
  render();
}

document.addEventListener('dragend', () => {
  endTaskDrag();
  finishDragRefresh();
});

byId('move-destination').addEventListener('change', (event) => {
  byId('move-task').disabled = !event.target.value;
});
byId('move-task').addEventListener('click', () => {
  const destination = byId('move-destination').value;
  if (!destination) return;
  ui.actionDialog.close();
  moveTask(actionTaskId, destination);
});
byId('edit-task').addEventListener('click', () => {
  const task = state.tasks.find(({ id }) => id === actionTaskId);
  ui.actionDialog.close();
  if (task) openTask(task.destination, task);
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!ui.lists.contains(event.target)) ui.lists.open = false;
  if (!button) return;

  if (button.hasAttribute('data-close')) button.closest('dialog').close();
  if (button.dataset.starTask) starTask(button.dataset.starTask);
  if (button.dataset.addTask) openTask(button.dataset.addTask);
  if (button.dataset.editTask) {
    const task = state.tasks.find(({ id }) => id === button.dataset.editTask);
    if (task) openActions(task);
  }
  if (button.dataset.editList) {
    const list = [...defaults, ...state.lists].find(({ id }) => id === button.dataset.editList);
    if (list) openList(list);
  }
});

document.addEventListener('change', (event) => {
  const input = event.target;
  if (input.dataset.taskCheck) {
    const id = input.dataset.taskCheck;
    const checked = input.checked;
    const day = dailyDate();
    update((current) => {
      const task = current.tasks.find((item) => item.id === id);
      if (task) setTaskDone(task, checked, day);
    });
    if (checked) {
      notify('Task completed.', () => {
        update((current) => {
          const task = current.tasks.find((item) => item.id === id);
          if (task && isTaskDone(task, day)) setTaskDone(task, false, day);
        });
      });
    }
  }
  if (input.dataset.listVisibility) {
    const id = input.dataset.listVisibility;
    update((current) => {
      const hidden = new Set(current.hidden);
      if (input.checked) hidden.delete(id);
      else hidden.add(id);
      current.hidden = [...hidden];
    });
  }
});

document.addEventListener('input', (event) => {
  const input = event.target;
  if (['title', 'titles', 'items'].includes(input.name)) input.setCustomValidity('');
  if (input.form?.dataset.quickAdd) sizeQuickEntry(input);
});

ui.taskForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = ui.taskForm.elements;
  const taskId = editingTask;
  const titles = taskId ? [requireTitle(fields.title)].filter(Boolean) : taskTitles(fields.titles);
  if (!titles?.length) return;
  const destination = fields.destination.value;
  const due = fields.due.value;
  const daily = fields.daily.checked;
  const starred = fields.starred.checked;
  ui.taskDialog.close();
  update((current) => saveTasks(current, { id: taskId, titles, destination, due, daily, starred }));
  if (state.hidden.includes(destination)) {
    const list = [dump, ...state.lists].find(({ id }) => id === destination);
    if (list) notify(`Saved in ${listDetails(list).title}.`);
  }
});

ui.listForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = ui.listForm.elements;
  const title = requireTitle(fields.title);
  if (!title) return;

  const listId = editingList;
  const appearance = listAppearance({ title, description: fields.description.value, color: fields.color.value });
  const itemTitles = taskTitles(fields.items, false);
  if (!itemTitles) return;
  const newListId = newId();
  ui.listDialog.close();
  update((current) => {
    if (listId) {
      const list = current.lists.find(({ id }) => id === listId);
      if (list) Object.assign(list, appearance, { example: false });
      else if (defaults.some(({ id }) => id === listId)) current.listSettings[listId] = appearance;
    } else {
      current.lists.push({ id: newListId, ...appearance });
      saveTasks(current, { titles: itemTitles, destination: newListId });
    }
  });
  if (!listId && state.view === 'all') {
    const input = document.querySelector(`[data-focus="quick-${newListId}"]`);
    input?.scrollIntoView({ block: 'nearest' });
    input?.focus({ preventScroll: true });
  }
});

ui.sideLists.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  const input = form.elements.titles;
  const titles = taskTitles(input);
  if (!titles?.length) return;

  const destination = form.dataset.quickAdd;
  input.value = '';
  update((current) => saveTasks(current, { titles, destination }));
  focusControl(`quick-${destination}`);
});

byId('delete-task').addEventListener('click', () => {
  const id = editingTask;
  let deleted;
  ui.taskDialog.close();
  update((current) => {
    deleted = current.tasks.find((task) => task.id === id);
    current.tasks = current.tasks.filter((task) => task.id !== id);
  });
  if (deleted) {
    notify('Task deleted.', () => {
      update((current) => {
        if (!current.tasks.some((task) => task.id === id)) {
          const exists = destinationLists(current).some((list) => list.id === deleted.destination);
          current.tasks.push(exists ? deleted : { ...deleted, destination: dump.id });
        }
      });
    });
  }
});

byId('delete-list').addEventListener('click', () => {
  refreshBrowserState();
  const count = state.tasks.filter((task) => task.destination === editingList).length;
  if (count) {
    approvedDeleteCount = count;
    byId('delete-list-message').textContent = `This will also delete ${count} ${count === 1 ? 'task' : 'tasks'}.`;
    byId('delete-list-confirmation').hidden = false;
    byId('confirm-delete-list').focus();
  } else {
    deleteList(0);
  }
});
byId('confirm-delete-list').addEventListener('click', () => deleteList(approvedDeleteCount));

function deleteList(approvedCount) {
  refreshBrowserState();
  const id = editingList;
  if (state.tasks.filter((task) => task.destination === id).length !== approvedCount) {
    byId('delete-list-confirmation').hidden = true;
    byId('delete-list').focus();
    notify('The list changed. Review it before deleting.');
    return;
  }
  let deletedList;
  let deletedTasks;
  let wasHidden;
  ui.listDialog.close();
  update((current) => {
    deletedList = current.lists.find((list) => list.id === id);
    if (!deletedList) return;
    deletedTasks = current.tasks.filter((task) => task.destination === id);
    if (deletedTasks.length !== approvedCount) {
      deletedList = null;
      return;
    }
    wasHidden = current.hidden.includes(id);
    current.lists = current.lists.filter((list) => list.id !== id);
    current.tasks = current.tasks.filter((task) => task.destination !== id);
    current.hidden = current.hidden.filter((listId) => listId !== id);
  });
  if (deletedList) {
    notify('List deleted.', () => {
      update((current) => {
        if (!current.lists.some((list) => list.id === id)) {
          current.lists.push(deletedList);
          current.tasks.push(...deletedTasks);
          if (wasHidden) current.hidden.push(id);
        }
      });
    });
  }
}

ui.clearExamples.addEventListener('click', () => {
  let deletedTasks;
  let deletedLists;
  let hiddenIds;
  update((current) => {
    deletedTasks = current.tasks.filter((task) => task.example);
    current.tasks = current.tasks.filter((task) => !task.example);
    deletedLists = current.lists.filter((list) => list.example && !current.tasks.some((task) => task.destination === list.id));
    const ids = new Set(deletedLists.map((list) => list.id));
    hiddenIds = current.hidden.filter((id) => ids.has(id));
    current.lists = current.lists.filter((list) => !ids.has(list.id));
    current.hidden = current.hidden.filter((id) => !ids.has(id));
  });
  notify('Examples cleared.', () => {
    update((current) => {
      current.lists.push(...deletedLists);
      current.tasks.push(...deletedTasks);
      current.hidden.push(...hiddenIds);
    });
  });
});

ui.undo.addEventListener('click', () => {
  undoAction?.();
  notify('Change undone.');
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ui.lists.open) {
    ui.lists.open = false;
    ui.lists.querySelector('summary').focus();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.isComposing) return;
  if (event.key === 'Enter' && !event.shiftKey && event.target.matches('textarea[data-task-lines]')) {
    event.preventDefault();
    event.target.form.requestSubmit();
    return;
  }
  if (event.target.closest('input, select, textarea, [contenteditable]') || document.querySelector('dialog[open]')) return;
  if (event.key.toLowerCase() === 'n') {
    event.preventDefault();
    openTask();
  }
});
window.addEventListener('storage', (event) => {
  if (native || ![storageKey, backupKey, null].includes(event.key)) return;
  if (taskDrag) {
    pendingStorageRefresh = true;
    return;
  }
  refreshBrowserState();
  render();
});

function refreshDaily() {
  const now = new Date();
  if (!taskDrag) render(now);
  clearTimeout(dailyTimer);
  const timeout = taskDrag ? 1000 : Math.max(0, nextDailyReset(now).getTime() - Date.now());
  dailyTimer = setTimeout(refreshDaily, timeout);
}

window.addEventListener('focus', () => {
  if (!taskDrag) refreshDaily();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !taskDrag) refreshDaily();
});

function importBackup(text) {
  const { status, board: incoming } = decodeBoard(text);
  if (status !== 'ready') {
    notify('Choose a valid Panel Plan backup.');
    return;
  }
  let count = 0;
  update((current) => {
    const isEmpty = !current.lists.length && !current.tasks.length;
    const listIds = new Set(current.lists.map(({ id }) => id));
    const taskIds = new Set(current.tasks.map(({ id }) => id));
    current.lists.push(...incoming.lists.filter(({ id }) => !listIds.has(id)));
    const tasks = incoming.tasks.filter(({ id }) => !taskIds.has(id));
    current.tasks.push(...tasks);
    count = tasks.length;
    if (isEmpty) {
      current.hidden = incoming.hidden;
      current.view = incoming.view;
    }
    current.listSettings = { ...incoming.listSettings, ...current.listSettings };
  });
  notify(`Backup imported · ${count} ${count === 1 ? 'task' : 'tasks'} added.`);
}

byId('export-board').addEventListener('click', () => {
  const json = JSON.stringify(state, null, 2);
  if (native) {
    native.exportBackup(state);
    return;
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Panel-Plan-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
});
byId('import-board').addEventListener('click', () => {
  if (native) native.importBackup();
  else byId('backup-file').click();
});
byId('backup-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 10000000) throw new Error('Backup too large');
    importBackup(await file.text());
  } catch {
    notify('Could not read this backup.');
  }
});

if (native) {
  windowButton.hidden = false;
  windowButton.addEventListener('click', native.toggleWindow);
  byId('quit-app').hidden = false;
  byId('quit-app').addEventListener('click', native.quit);
}

const restoreDialog = byId('restore-dialog');
const confirmRestore = byId('confirm-restore');
const cancelRestore = byId('cancel-restore');
let selectedRecovery;

restoreDialog.addEventListener('cancel', (event) => {
  if (confirmRestore.disabled) event.preventDefault();
});

byId('restore-board').addEventListener('click', () => {
  if (!recovery) return;
  selectedRecovery = recovery;
  restoreDialog.showModal();
});

confirmRestore.addEventListener('click', async () => {
  const selected = selectedRecovery;
  if (!selected) return;
  confirmRestore.disabled = true;
  cancelRestore.disabled = true;
  ++saveSequence;
  const status = await storage.restore(selected.text);
  confirmRestore.disabled = false;
  cancelRestore.disabled = false;
  restoreDialog.close();
  if (status !== 'ready') {
    showStorageStatus(status === 'write-failed' ? 'restore-failed' : status);
    return;
  }
  snapshot = { status: 'ready' };
  recovery = null;
  quickDrafts.clear();
  for (const field of ui.sideLists.querySelectorAll('textarea')) field.value = '';
  state = selected.board;
  showStorageStatus('ready');
  render();
  byId('new-task').focus();
  notify('Board restored from its last backup.');
});

showStorageStatus(snapshotStatus());
refreshDaily();
