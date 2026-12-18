'use strict';

const PanelPlanBoard = (() => {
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
  function dateKey(day) {
    const month = String(day.getMonth() + 1).padStart(2, '0');
    const date = String(day.getDate()).padStart(2, '0');
    return `${day.getFullYear()}-${month}-${date}`;
  }

  function localDate(offset = 0, now = new Date()) {
    const day = new Date(now);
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

  function listDetails(list, board) {
    return { ...list, ...board.listSettings[list.id] };
  }


  function nextDailyReset(now) {
    const next = new Date(now);
    next.setHours(6, 0, 0, 0);
    if (next <= now) {
      next.setDate(next.getDate() + 1);
      next.setHours(6, 0, 0, 0);
    }
    return next;
  }

  function taskBatch(text) {
    const titles = text.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean);
    const error = titles.some((title) => title.length > 200)
      ? 'Keep each task to 200 characters or fewer.' : '';
    return { titles: error ? [] : titles, error };
  }

  function destinationLists(board) {
    return [dump, ...panels, ...board.lists];
  }

  function saveTasks(board, { id, titles, destination, due, daily, starred }, now = new Date()) {
    const target = destinationLists(board).some((list) => list.id === destination) ? destination : dump.id;
    if (!id) {
      board.tasks.push(...titles.map((title) => newTask(title, target, due, daily, starred)));
      return;
    }
    const task = board.tasks.find((item) => item.id === id);
    if (!task) return;
    const day = dailyDate(now);
    const done = isTaskDone(task, day);
    Object.assign(task, { title: titles[0], destination: target, due, daily, starred, example: false });
    setTaskDone(task, done, day);
  }

  function starTask(board, id, force = false) {
    const task = board.tasks.find((item) => item.id === id);
    if (!task) return;
    task.starred = force || !task.starred;
    task.example = false;
  }

  function canMoveTask(task, destination) {
    return !!task && (destination === focus.id ? !task.starred : task.destination !== destination);
  }

  function moveTask(board, id, destination) {
    const task = board.tasks.find((item) => item.id === id);
    if (!canMoveTask(task, destination)) return;
    if (destination === focus.id) {
      starTask(board, id, true);
      return;
    }
    const target = destinationLists(board).find((list) => list.id === destination);
    if (!target) return;
    task.destination = destination;
    task.example = false;
    return listDetails(target, board).title;
  }

  function tasksFor(board, listId) {
    const tasks = board.tasks.filter((task) => listId === focus.id ? task.starred : task.destination === listId);
    if (listId === 'deadline') tasks.sort((a, b) => (a.due || '9999-99-99').localeCompare(b.due || '9999-99-99'));
    return tasks;
  }

  function boardView(board) {
    return {
      focusVisible: board.view !== 'core',
      panels: board.view === 'focus' ? [] : panels,
      sideLists: board.view === 'all' ? [dump, ...board.lists].filter(({ id }) => !board.hidden.includes(id)) : [],
    };
  }

  return { panels, dump, focus, defaults, views, sideColor, localDate, dailyDate, nextDailyReset,
    isTaskDone, setTaskDone, newId, examples, emptyBoard, listAppearance, listDetails,
    taskBatch, destinationLists, saveTasks, starTask, canMoveTask, moveTask, tasksFor, boardView };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PanelPlanBoard;
