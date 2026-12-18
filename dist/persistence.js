'use strict';

const PanelPlanPersistence = (() => {
  const { panels, dump, focus, defaults, views, listAppearance } =
    typeof module === 'undefined' ? PanelPlanBoard : require('./board.js');
  const storageKey = 'panel-plan-v1';
  const backupKey = 'panel-plan-v1-last-known-good';
  const damagedKey = 'panel-plan-v1-damaged';

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function normalize(value) {
    if (!value || !Array.isArray(value.tasks)) return { status: 'invalid' };
    let damaged = ['lists', 'hidden'].some((key) => key in value && !Array.isArray(value[key]));
    const savedLists = Array.isArray(value.lists) ? value.lists : [];
    const savedHidden = Array.isArray(value.hidden) ? value.hidden : [];
    const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(id);
    const validTitle = (title) => typeof title === 'string' && title.trim().length > 0;
    const destinations = new Set([dump.id, ...panels.map(({ id }) => id)]);
    const originalListIds = new Set(savedLists.map((list) => list?.id));
    const migratedLists = new Map();
    const lists = [];
    const seenLists = new Set();
    for (const list of savedLists) {
      if (!list || !validId(list.id) || !validTitle(list.title) || seenLists.has(list.id)) {
        damaged = true;
        continue;
      }
      seenLists.add(list.id);
      let id = list.id;
      if (['personal', 'daily', focus.id].includes(id)) {
        let suffix = 1;
        do { id = `custom-${list.id}-${suffix++}`; } while (originalListIds.has(id));
      }
      if (destinations.has(id)) {
        damaged = true;
        continue;
      }
      destinations.add(id);
      if (id !== list.id) migratedLists.set(list.id, id);
      lists.push({ id, ...listAppearance(list), example: list.example === true });
    }
    const taskIds = new Set();
    const tasks = [];
    for (const task of value.tasks) {
      if (!task || !validId(task.id) || !validTitle(task.title) || taskIds.has(task.id)) {
        damaged = true;
        continue;
      }
      taskIds.add(task.id);
      const original = migratedLists.get(task.destination) ?? task.destination;
      const destination = destinations.has(original) ? original : dump.id;
      const due = typeof task.due === 'string' && validDate(task.due) ? task.due : '';
      const daily = task.daily === true || original === 'daily';
      const item = { id: task.id, title: task.title, destination, due, daily, starred: task.starred === true || original === focus.id,
        done: task.done === true, example: task.example === true };
      if (daily && typeof task.completedDay === 'string' && validDate(task.completedDay)) {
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
    const board = {
      tasks, lists, listSettings, view: views.includes(value.view) ? value.view : 'all',
      hidden: [...new Set(savedHidden.map((id) => migratedLists.get(id) ?? id).filter((id) => sideIds.has(id)))],
    };
    return { status: damaged ? 'invalid' : 'ready', board };
  }


  function decodeBoard(text) {
    if (text === null) return { status: 'missing' };
    try {
      return normalize(JSON.parse(text.replace(/^\uFEFF/, '')));
    } catch {
      return { status: 'invalid' };
    }
  }

  function browserStore(getStorage) {
    let lastText;
    let lastBackup;
    let status = 'unavailable';
    let dirty = false;

    return {
      refresh() {
        if (dirty) return null;
        let text, backup;
        try {
          const storage = getStorage();
          text = storage.getItem(storageKey);
          backup = storage.getItem(backupKey);
        } catch {
          status = 'unavailable';
          return { status };
        }
        if (text === lastText && backup === lastBackup && status !== 'unavailable') return null;
        lastText = text;
        lastBackup = backup;
        const snapshot = decodeBoard(text);
        status = snapshot.status;
        return { ...snapshot, backup };
      },

      save(board) {
        dirty = true;
        if (status === 'invalid' || status === 'unavailable') return status;
        if (status === 'missing' && decodeBoard(lastBackup).status === 'ready') return 'missing-with-backup';
        let storage, text;
        try {
          storage = getStorage();
          if (storage.getItem(storageKey) !== lastText) return 'conflict';
          text = JSON.stringify(board);
          storage.setItem(storageKey, text);
          lastText = text;
          status = 'ready';
          dirty = false;
        } catch {
          return 'write-failed';
        }

        try {
          storage.setItem(backupKey, text);
          lastBackup = text;
          return 'ready';
        } catch {
          return 'backup-failed';
        }
      },

      restore(text) {
        if (status !== 'invalid' && status !== 'missing') return 'conflict';
        if (decodeBoard(text).status !== 'ready') return 'write-failed';
        try {
          const storage = getStorage();
          if (storage.getItem(storageKey) !== lastText || storage.getItem(backupKey) !== text) return 'conflict';
          if (lastText !== null) storage.setItem(damagedKey, lastText);
          storage.setItem(storageKey, text);
          lastText = text;
          lastBackup = text;
          status = 'ready';
          dirty = false;
          return 'ready';
        } catch {
          return 'write-failed';
        }
      },
    };
  }

  return { storageKey, backupKey, decodeBoard, browserStore };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PanelPlanPersistence;
