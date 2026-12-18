'use strict';

const panels = [
  { id: 'deadline', title: 'Critical', description: 'Immediate & high-impact', color: '#f37b68' },
  { id: 'develop', title: 'Architect', description: 'Strategic & long-term', color: '#84baf4' },
  { id: 'upkeep', title: 'Maintain', description: 'Routine & delegated', color: '#a5cd73' },
  { id: 'sandbox', title: 'Explore', description: 'Optional & capped', color: '#c6a4f2' },
];
const dump = { id: 'dump', title: 'Dump Zone', color: '#f7cb60' };
const focus = { id: 'focus', title: 'Focus', description: 'Priorities first', color: '#ffd575' };
const defaults = [focus, dump, ...panels];
const views = ['all', 'focus', 'core'];
const sideColor = '#fae1a7';
const storageKey = 'panel-plan-v1';
const bridge = window.webkit?.messageHandlers?.panelPlan;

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

function dateKey(day) {
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const date = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${date}`;
}

function localDate(offset = 0) {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return dateKey(day);
}

function dailyDate(now = new Date()) {
  const day = new Date(now);
  if (day.getHours() < 6) day.setDate(day.getDate() - 1);
  return dateKey(day);
}

function isTaskDone(task, day = dailyDate()) {
  return task.daily ? task.completedDay === day : task.done;
}

function setTaskDone(task, done, day = dailyDate()) {
  task.done = done;
  if (done && task.daily) task.completedDay = day;
  else delete task.completedDay;
}

function newId() {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (number) => number.toString(16)).join('-');
}

function newTask(title, destination, due = '', daily = false, starred = false) {
  return { id: newId(), title, destination, due, done: false, daily, starred };
}

function examples() {
  const list = { id: 'example-errands', title: 'Weekend errands', example: true };
  const tasks = [
    ['Submit course assignment', 'deadline', localDate()],
    ['Send revised floor plan', 'deadline', localDate(2)],
    ['Finish internship application', 'deadline', localDate(5)],
    ['Build a practice API endpoint', 'develop'],
    ['Work through a Python lesson', 'develop'],
    ['Outline the next study block', 'develop', '', true],
    ['Order pantry staples', 'upkeep'],
    ['Tidy up project files', 'upkeep'],
    ['Pay the internet bill', 'upkeep', '', true],
    ['Sketch a weekend app idea', 'sandbox'],
    ['Try a new bread recipe', 'sandbox'],
    ['Look into a standing desk shortcut', 'dump'],
    ['Ideas for the garden beds', 'dump'],
    ['Pick up library books', list.id],
    ['Drop off returns', list.id, '', true],
  ].map(([title, destination, due, done]) => ({ ...newTask(title, destination, due), done: !!done, example: true }));

  return { ...emptyBoard(), tasks, lists: [list] };
}

function emptyBoard() {
  return { tasks: [], lists: [], hidden: [], listSettings: {}, view: 'all' };
}

function listAppearance(value) {
  return {
    title: value.title.trim().slice(0, 60),
    description: typeof value.description === 'string' ? value.description.trim().slice(0, 80) : '',
    color: typeof value.color === 'string' && /^#[\da-f]{6}$/i.test(value.color) ? value.color : sideColor,
  };
}

function listDetails(list, board = state) {
  return { ...list, ...board.listSettings[list.id] };
}

function normalize(value) {
  if (!value || !['tasks', 'lists', 'hidden'].every((key) => Array.isArray(value[key]))) return null;
  const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(id);
  const validTitle = (title) => typeof title === 'string' && title.trim().length > 0;
  const destinations = new Set([dump.id, ...panels.map(({ id }) => id)]);
  const originalListIds = new Set(value.lists.map((list) => list?.id));
  const migratedLists = new Map();
  const lists = [];
  for (const list of value.lists) {
    if (!list || !validId(list.id) || !validTitle(list.title)) continue;
    let id = list.id;
    if (['personal', 'daily', focus.id].includes(id)) {
      let suffix = 1;
      do { id = `custom-${list.id}-${suffix++}`; } while (originalListIds.has(id));
    }
    if (destinations.has(id)) continue;
    destinations.add(id);
    if (id !== list.id) migratedLists.set(list.id, id);
    lists.push({ id, ...listAppearance(list), example: list.example === true });
  }
  const taskIds = new Set();
  const tasks = [];
  for (const task of value.tasks) {
    if (!task || !validId(task.id) || !validTitle(task.title) || taskIds.has(task.id)) continue;
    taskIds.add(task.id);
    const original = migratedLists.get(task.destination) ?? task.destination;
    const destination = destinations.has(original) ? original : dump.id;
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(task.due) ? task.due : '';
    const daily = task.daily === true || original === 'daily';
    const item = { id: task.id, title: task.title, destination, due, daily, starred: task.starred === true,
      done: task.done === true, example: task.example === true };
    if (daily && typeof task.completedDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(task.completedDay)) {
      item.completedDay = task.completedDay;
    }
    tasks.push(item);
  }
  const sideIds = new Set([dump.id, ...lists.map(({ id }) => id)]);
  const listSettings = {};
  for (const list of defaults) {
    const settings = value.listSettings?.[list.id];
    if (settings && validTitle(settings.title)) listSettings[list.id] = listAppearance(settings);
  }
  return {
    tasks, lists, listSettings, view: views.includes(value.view) ? value.view : 'all',
    hidden: [...new Set(value.hidden.map((id) => migratedLists.get(id) ?? id).filter((id) => sideIds.has(id)))],
  };
}

function readState() {
  try {
    return normalize(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    // The board can still be used in this session.
  }
  return null;
}

let state = bridge
  ? (normalize(window.panelPlanInitialState) ?? emptyBoard())
  : (readState() ?? examples());
let editingTask = null;
let actionTaskId = null;
let editingList = null;
let undoAction;
let toastTimer;
let dailyTimer;
let taskDrag = null;

function saveState() {
  try {
    const json = JSON.stringify(state);
    if (bridge) bridge.postMessage({ action: 'save', json });
    else localStorage.setItem(storageKey, json);
  } catch {
    notify('Could not save. Export a backup to keep these changes.');
  }
}

function update(change) {
  if (!bridge) state = readState() ?? state;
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

function taskList(destination, emptyMessage) {
  const inFocus = destination === focus.id;
  const tasks = state.tasks.filter((task) => inFocus ? task.starred : task.destination === destination);
  if (!tasks.length) return `<ul class="task-list"><li class="empty-note">${emptyMessage}</li></ul>`;
  if (destination === 'deadline') tasks.sort((a, b) => (a.due || '9999-99-99').localeCompare(b.due || '9999-99-99'));
  const day = dailyDate();
  const open = tasks.filter((task) => !isTaskDone(task, day));
  const recurringDone = tasks.filter((task) => task.daily && isTaskDone(task, day));
  const done = tasks.filter((task) => !task.daily && task.done);
  return `
    <ul class="task-list">${open.map((task) => taskMarkup(task, false, inFocus)).join('')}${recurringDone.map((task) => taskMarkup(task, true, inFocus)).join('')}${!open.length && !recurringDone.length ? '<li class="empty-note">No open tasks.</li>' : ''}</ul>
    ${done.length ? `<details class="completed" data-completed="${escapeHtml(destination)}"><summary>${done.length} done</summary><ul class="task-list">${done.map((task) => taskMarkup(task, true, inFocus)).join('')}</ul></details>` : ''}`;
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

function panelMarkup(list) {
  const panel = listDetails(list);
  return `
    <section class="panel ${panel.id}" style="${listStyle(panel)}" data-drop-list="${panel.id}" aria-labelledby="title-${panel.id}">
      ${listHeading(panel, 'panel-head')}
      ${taskList(panel.id, panel.id === focus.id ? 'Star a task or drag it here.' : 'No tasks to show.')}
      ${panel.id === focus.id ? '' : `<button type="button" class="panel-add" data-add-task="${panel.id}" data-focus="add-${panel.id}" aria-label="Add task to ${escapeHtml(panel.title)}"><span aria-hidden="true">+</span> Add task</button>`}
    </section>`;
}

function sideMarkup(list) {
  const id = escapeHtml(list.id);
  const title = escapeHtml(list.title);
  const isDump = list.id === dump.id;
  return `
    <section class="side-card ${isDump ? 'dump' : ''}" style="${listStyle(list)}" data-drop-list="${id}" aria-labelledby="title-${id}">
      ${listHeading(list, 'side-head')}
      ${taskList(list.id, isDump ? 'Nothing to sort right now.' : 'No items to show.')}
      <form class="quick-add" data-quick-add="${id}">
        <textarea name="titles" data-task-lines rows="1" maxlength="12000" required placeholder="Add items…" aria-label="Add items to ${title}" title="Shift+Enter for another item · Enter to save" data-focus="quick-${id}"></textarea>
        <button type="submit" aria-label="Add to ${title}">+</button>
      </form>
    </section>`;
}

function render() {
  endTaskDrag();
  const focusKey = document.activeElement?.dataset.focus;
  const expanded = new Set([...document.querySelectorAll('.completed[open]')].map((node) => node.dataset.completed));
  const drafts = new Map([...ui.sideLists.querySelectorAll('.quick-add textarea')].map((input) => [input.dataset.focus, input.value]));
  const sideLists = [dump, ...state.lists].map((list) => listDetails(list));
  const visible = sideLists.filter((list) => !state.hidden.includes(list.id));
  const tasks = state.tasks.filter((task) => panels.some((panel) => panel.id === task.destination));
  const day = dailyDate();
  const open = tasks.filter((task) => !isTaskDone(task, day)).length;

  ui.boardCount.textContent = `${open} open · ${tasks.length - open} done`;
  ui.view.value = state.view;
  ui.focus.hidden = state.view === 'core';
  ui.focus.innerHTML = panelMarkup(focus);
  ui.workbench.hidden = state.view === 'focus';
  ui.clearExamples.hidden = !state.tasks.some((task) => task.example) && !state.lists.some((list) => list.example);
  ui.board.innerHTML = panels.map(panelMarkup).join('');
  ui.sideLists.innerHTML = visible.map(sideMarkup).join('');
  for (const node of document.querySelectorAll('.completed')) node.open = expanded.has(node.dataset.completed);
  ui.sidebar.hidden = state.view === 'core' || visible.length === 0;
  ui.workbench.classList.toggle('lists-hidden', ui.sidebar.hidden);

  ui.visibility.innerHTML = sideLists.map((list) => {
    const id = escapeHtml(list.id);
    const count = list.id === dump.id ? state.tasks.filter((task) => task.destination === dump.id && !isTaskDone(task, day)).length : null;
    return `<label class="menu-option"><input type="checkbox" data-list-visibility="${id}" data-focus="visibility-${id}" ${state.hidden.includes(list.id) ? '' : 'checked'}> ${escapeHtml(list.title)}${count === null ? '' : ` <span class="menu-count">${count}</span>`}</label>`;
  }).join('');

  for (const input of ui.sideLists.querySelectorAll('.quick-add textarea')) {
    input.value = drafts.get(input.dataset.focus) ?? '';
    sizeQuickEntry(input);
  }
  if (focusKey) focusControl(focusKey);
}

function focusControl(key) {
  document.querySelector(`[data-focus="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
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

function taskTitles(input) {
  const titles = input.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const message = !titles.length ? 'Enter at least one task.' :
    titles.some((title) => title.length > 200) ? 'Keep each task to 200 characters or fewer.' : '';
  input.setCustomValidity(message);
  if (message) input.reportValidity();
  return message ? [] : titles;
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
  fields.description.value = details?.description ?? '';
  fields.color.value = details?.color ?? sideColor;
  byId('list-dialog-title').textContent = list ? 'Edit list' : 'Create a list';
  byId('list-items-label').hidden = !!list;
  byId('delete-list').hidden = !list || defaults.some(({ id }) => id === list.id);
  byId('save-list').textContent = list ? 'Save list' : 'Create list';
  ui.listDialog.showModal();
}

byId('new-task').addEventListener('click', () => openTask());
byId('create-list').addEventListener('click', () => openList());
ui.view.addEventListener('change', () => {
  const view = ui.view.value;
  if (views.includes(view)) update((current) => { current.view = view; });
});

function starTask(id, force = false) {
  update((current) => {
    const task = current.tasks.find((item) => item.id === id);
    if (task) {
      task.starred = force || !task.starred;
      task.example = false;
    }
  });
}

function openActions(task) {
  actionTaskId = task.id;
  byId('action-task').textContent = task.title;
  byId('move-destination').innerHTML = '<option value="">Choose a list</option>' + destinationOptions(task.destination);
  ui.actionDialog.showModal();
}

function moveTask(id, destination) {
  let movedTo;
  update((current) => {
    const target = [dump, ...panels, ...current.lists].find((list) => list.id === destination);
    const task = current.tasks.find((item) => item.id === id);
    if (target && task && task.destination !== destination) {
      task.destination = destination;
      task.example = false;
      movedTo = listDetails(target, current).title;
    }
  });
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
  return list && list.dataset.dropList !== taskDrag.origin ? list : null;
}

document.addEventListener('dragstart', (event) => {
  const grip = event.target.closest('[data-drag-task]');
  if (!grip || !event.dataTransfer) return;
  const task = state.tasks.find(({ id }) => id === grip.dataset.dragTask);
  if (!task) return;

  endTaskDrag();
  const row = grip.closest('.task');
  taskDrag = { id: task.id, origin: grip.closest('[data-drop-list]').dataset.dropList, row, highlight: null };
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
  const id = taskDrag.id;
  const matches = event.dataTransfer.getData('text/plain') === id;
  endTaskDrag();
  if (list && matches) {
    if (list.dataset.dropList === focus.id) starTask(id, true);
    else moveTask(id, list.dataset.dropList);
  }
});

document.addEventListener('dragend', endTaskDrag);

byId('move-destination').addEventListener('change', (event) => {
  if (!event.target.value) return;
  ui.actionDialog.close();
  moveTask(actionTaskId, event.target.value);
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
  if (input.name === 'title' || input.name === 'titles') input.setCustomValidity('');
  if (input.form?.dataset.quickAdd) sizeQuickEntry(input);
});

ui.taskForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = ui.taskForm.elements;
  const taskId = editingTask;
  const titles = taskId ? [requireTitle(fields.title)].filter(Boolean) : taskTitles(fields.titles);
  if (!titles.length) return;
  const destination = fields.destination.value;
  const due = fields.due.value;
  const daily = fields.daily.checked;
  const starred = fields.starred.checked;
  ui.taskDialog.close();
  update((current) => {
    const exists = [dump, ...panels, ...current.lists].some((list) => list.id === destination);
    const target = exists ? destination : dump.id;
    if (taskId) {
      const task = current.tasks.find((item) => item.id === taskId);
      if (task) {
        const day = dailyDate();
        const done = isTaskDone(task, day);
        Object.assign(task, { title: titles[0], destination: target, due, daily, starred, example: false });
        setTaskDone(task, done, day);
      }
    } else {
      current.tasks.push(...titles.map((title) => newTask(title, target, due, daily, starred)));
    }
  });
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
  const itemTitles = fields.items.value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const newListId = newId();
  ui.listDialog.close();
  update((current) => {
    if (listId) {
      const list = current.lists.find(({ id }) => id === listId);
      if (list) Object.assign(list, appearance, { example: false });
      else if (defaults.some(({ id }) => id === listId)) current.listSettings[listId] = appearance;
    } else {
      current.lists.push({ id: newListId, ...appearance });
      current.tasks.push(...itemTitles.map((item) => newTask(item, newListId)));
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
  if (!titles.length) return;

  const destination = form.dataset.quickAdd;
  input.value = '';
  update((current) => {
    const exists = destination === dump.id || current.lists.some((list) => list.id === destination);
    current.tasks.push(...titles.map((title) => newTask(title, exists ? destination : dump.id)));
  });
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
          const exists = [dump, ...panels, ...current.lists].some((list) => list.id === deleted.destination);
          current.tasks.push(exists ? deleted : { ...deleted, destination: dump.id });
        }
      });
    });
  }
});

byId('delete-list').addEventListener('click', () => {
  const id = editingList;
  let deletedList;
  let deletedTasks;
  let wasHidden;
  ui.listDialog.close();
  update((current) => {
    deletedList = current.lists.find((list) => list.id === id);
    if (!deletedList) return;
    deletedTasks = current.tasks.filter((task) => task.destination === id);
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
});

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
  if (bridge || (event.key !== storageKey && event.key !== null)) return;
  state = readState() ?? examples();
  render();
});
function refreshDaily() {
  render();
  clearTimeout(dailyTimer);
  const now = new Date();
  const next = new Date(now);
  next.setHours(6, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  dailyTimer = setTimeout(refreshDaily, next - now);
}

window.addEventListener('focus', () => {
  if (!taskDrag) refreshDaily();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !taskDrag) refreshDaily();
});

function importBackup(text) {
  let incoming;
  try { incoming = normalize(JSON.parse(text)); } catch { incoming = null; }
  if (!incoming) {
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
  if (bridge) {
    bridge.postMessage({ action: 'export', json });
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
  if (bridge) bridge.postMessage({ action: 'import' });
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

if (bridge) {
  const windowButton = byId('toggle-window');
  windowButton.hidden = false;
  windowButton.addEventListener('click', () => bridge.postMessage({ action: 'toggle-window' }));
  window.panelPlanSetWindowed = (windowed) => {
    windowButton.textContent = windowed ? 'Back to Menu Bar' : 'Open in Window';
  };
  byId('quit-app').hidden = false;
  byId('quit-app').addEventListener('click', () => bridge.postMessage({ action: 'quit' }));
  window.panelPlanImport = importBackup;
  window.panelPlanSaveError = () => notify('Could not save. Export a backup to keep these changes.');
}

refreshDaily();
if (!bridge) saveState();
