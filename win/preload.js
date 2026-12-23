const { contextBridge, ipcRenderer: ipc } = require('electron');
let clicks = [], screens = () => {};
ipc.on('menu', (_, i) => { if (i === 'open') { if (clicks[1]) clicks[1](); else ipc.invoke('through', false).then(() => ipc.invoke('show')); } else clicks[i]?.(); });
ipc.on('displays', () => screens());
contextBridge.exposeInMainWorld('onooDesk', {
  quit: () => ipc.invoke('quit'),
  permissions: { state: async () => ({ overlay: 'granted' }), request: async () => ({ overlay: 'granted' }), manage: async () => {} },
  window: {
    setOptions: async () => ({ applied: 'now' }), setVisibleOnAllWorkspaces: async () => {},
    setBounds: b => ipc.invoke('bounds', b), setIgnoreMouseEvents: v => ipc.invoke('through', v), show: () => ipc.invoke('show'), hide: () => ipc.invoke('hide')
  },
  screen: { getAllDisplays: () => ipc.invoke('displays'), onChange: f => { screens = f; } },
  tray: { set: t => { clicks = t.menu.map(m => m.click); return ipc.invoke('tray', { icon: t.icon, tip: t.toolTip, labels: t.menu.map(m => m.label) }); } },
  autoStart: process.windowsStore ? null : { get: () => ipc.invoke('auto'), set: v => ipc.invoke('auto', v) }   // Store apps: Windows does not let the program set this itself
});
