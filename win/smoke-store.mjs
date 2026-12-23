// the Store package is installed and started already (see store.yml): check that its page opened
let page; const wait = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40 && !page; i++) { await wait(1000); page = await fetch('http://127.0.0.1:9333/json').then(r => r.json()).then(l => l.find(x => x.type === 'page' && x.url.startsWith('app://onoo/'))).catch(() => null); }
if (!page) throw new Error('page did not open');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; }); await wait(4000);
const ask = expression => new Promise(r => { const id = Math.random() * 1e6 | 0; const f = m => { const d = JSON.parse(m.data); if (d.id === id) { ws.removeEventListener('message', f); r(d.result.result.value); } }; ws.addEventListener('message', f); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
const r = { title: await ask('document.title'), signIn: await ask("!document.querySelector('#auth').classList.contains('hide')"), displays: await ask('onooDesk.screen.getAllDisplays().then(d=>d.length)'), noAuto: await ask('onooDesk.autoStart === null'), version: await ask('onoo.version') };
console.log(r); process.exit(r.title === 'Оролцооны оноо' && r.signIn && r.displays && r.noAuto ? 0 : 1);
