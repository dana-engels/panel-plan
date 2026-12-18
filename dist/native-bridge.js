'use strict';

const PanelPlanNative = {
  connect(host, { setWindowed, importBackup }) {
    const handler = host.webkit?.messageHandlers?.panelPlan;
    if (!handler) return null;

    host.panelPlanSetWindowed = setWindowed;
    host.panelPlanImport = importBackup;
    setWindowed(host.panelPlanWindowed === true);

    async function send(action, json) {
      try {
        return await handler.postMessage({ action, json: json ?? '' });
      } catch {
        return 'write-failed';
      }
    }

    return {
      initial: host.panelPlanSnapshot ?? { status: 'unavailable' },
      save: (board) => send('save', JSON.stringify(board)),
      restore: (text) => send('restore', text),
      exportBackup: (board) => send('export', JSON.stringify(board, null, 2)),
      importBackup: () => send('import'),
      toggleWindow: () => send('toggle-window'),
      quit: () => send('quit'),
    };
  },
};
