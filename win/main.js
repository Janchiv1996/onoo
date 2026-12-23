// Оролцооны оноо for Windows: a see-through window over the slides, a tray icon, and nothing else.
const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, protocol, session, shell } = require('electron');
const path = require('path'), fs = require('fs');
const HOME = 'https://janchiv1996.github.io/onoo/', ORIGIN = 'app://onoo';
if (process.env.ONOO_DATA) app.setPath('userData', process.env.ONOO_DATA);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');   // keep the timing right while hidden
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, tray = null, through = false;
const bundled = path.join(__dirname, 'site'), newer = () => path.join(app.getPath('userData'), 'site');
const read = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const later = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
let root = bundled;
function choose() { const a = read(path.join(bundled, 'version.json')), b = read(path.join(newer(), 'version.json')); if (b && b.files?.every(f => fs.existsSync(path.join(newer(), f))) && later(b.version, a.version)) root = newer(); }
// the page can be improved without installing again: a newer copy is fetched in the background and used from the next start
async function update() {
  try {
    const get = async f => { const r = await fetch(HOME + f + '?t=' + Date.now()); if (!r.ok) throw new Error(f); return Buffer.from(await r.arrayBuffer()); };
    const raw = await get('version.json'), v = JSON.parse(raw); if (!later(v.version, read(path.join(root, 'version.json')).version) || !Array.isArray(v.files)) return;
    const tmp = newer() + '.new'; fs.rmSync(tmp, { recursive: true, force: true });
    for (const f of v.files) { if (!/^(fonts\/)?[\w.-]+$/.test(f) || f.includes('..')) throw new Error('name'); const to = path.join(tmp, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, await get(f)); }
    fs.writeFileSync(path.join(tmp, 'version.json'), raw);
    if (root !== newer()) { fs.rmSync(newer(), { recursive: true, force: true }); fs.renameSync(tmp, newer()); } else fs.renameSync(tmp, newer() + '.next');
  } catch {}
}
function settle() { const n = newer() + '.next'; if (fs.existsSync(path.join(n, 'version.json'))) { fs.rmSync(newer(), { recursive: true, force: true }); fs.renameSync(n, newer()); } }

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', json: 'application/json', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const mine = e => win && e.sender === win.webContents && e.senderFrame?.url.startsWith(ORIGIN + '/');
const on = (name, f) => ipcMain.handle(name, (e, ...a) => { if (!mine(e)) throw new Error('no'); return f(...a); });
const display = (d, _, all) => ({ id: d.id, internal: all.some(x => x.internal) ? !!d.internal : all.length > 1 && d.id === screen.getPrimaryDisplay().id, bounds: d.bounds, size: d.size });
const ask = i => win?.webContents.send('menu', i);

on('show', () => { if (through) win.showInactive(); else { win.show(); win.focus(); } win.setAlwaysOnTop(true, 'screen-saver'); });
on('hide', () => win.hide());
on('through', v => { through = !!v; win.setIgnoreMouseEvents(through, { forward: true }); });
on('bounds', b => { if (b && [b.x, b.y, b.width, b.height].every(Number.isFinite)) win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); });
on('displays', () => screen.getAllDisplays().map(display));
on('quit', () => app.quit());
const setTray = (img, tip, labels) => {
  img = img.resize({ width: 32, height: 32 });
  if (!tray) { tray = new Tray(img); tray.on('click', () => ask('open')); } else tray.setImage(img);
  tray.setToolTip(String(tip).slice(0, 100));
  tray.setContextMenu(Menu.buildFromTemplate([...labels.map((label, i) => ({ label: String(label), click: () => ask(labels.length > 1 ? i : 'open') })), { type: 'separator' }, { label: 'Гарах', click: () => app.quit() }]));
};
on('tray', ({ icon, tip, labels }) => setTray(nativeImage.createFromDataURL(String(icon)), tip, labels));
on('auto', v => { if (typeof v === 'boolean') app.setLoginItemSettings({ openAtLogin: v }); return app.getLoginItemSettings().openAtLogin; });

app.on('second-instance', () => ask('open'));
app.on('window-all-closed', () => app.quit());
app.whenReady().then(() => {
  settle(); choose(); Menu.setApplicationMenu(null);
  protocol.handle('app', r => {
    const u = new URL(r.url), f = path.normalize(path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)));
    if (u.host !== 'onoo' || !f.startsWith(root + path.sep) || !fs.existsSync(f)) return new Response('', { status: 404 });
    return new Response(fs.readFileSync(f), { headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' } });
  });
  session.defaultSession.setPermissionRequestHandler((_, p, ok) => ok(p === 'clipboard-sanitized-write'));
  const d = screen.getPrimaryDisplay().bounds;
  win = new BrowserWindow({ ...d, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: 'Оролцооны оноо',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, devTools: !app.isPackaged } });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(({ url }) => { if (url === HOME + 'privacy.html') shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, to) => { if (!to.startsWith(ORIGIN + '/')) e.preventDefault(); });
  for (const n of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(n, () => win?.webContents.send('displays'));
  setTray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')), 'Оролцооны оноо', ['Нээх']);
  win.on('closed', () => { win = null; });
  win.loadURL(ORIGIN + '/index.html');
  setTimeout(update, 15000); setInterval(update, 6 * 3600e3);
});
