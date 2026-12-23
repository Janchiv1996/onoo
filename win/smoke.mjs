// starts the installed program on Windows and checks that its page really opens
import { spawn } from 'child_process'; import path from 'path'; import fs from 'fs';
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'oroltsoo', 'Oroltsoo.exe'); if (!fs.existsSync(exe)) throw new Error('not installed: ' + exe);
const p = spawn(exe, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }); let page;
for (let i = 0; i < 40 && !page; i++) { await new Promise(r => setTimeout(r, 1000)); page = await fetch('http://127.0.0.1:9333/json').then(r => r.json()).then(l => l.find(x => x.type === 'page' && x.url.startsWith('app://onoo/'))).catch(() => null); }
if (!page) throw new Error('page did not open');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; }); await new Promise(r => setTimeout(r, 4000));
const ask = expression => new Promise(r => { const id = Math.random() * 1e6 | 0; const f = m => { const d = JSON.parse(m.data); if (d.id === id) { ws.removeEventListener('message', f); r(d.result.result.value); } }; ws.addEventListener('message', f); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
const r = { title: await ask('document.title'), signIn: await ask("!document.querySelector('#auth').classList.contains('hide')"), displays: await ask('onooDesk.screen.getAllDisplays().then(d=>d.length)'), clear: await ask('getComputedStyle(document.body).backgroundColor'), version: await ask('onoo.version') };
console.log(r); p.kill(); if (r.title !== 'Оролцооны оноо' || !r.signIn || !r.displays) process.exit(1); process.exit(0);
