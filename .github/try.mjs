const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((p) => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let n = 0; const wait = {};
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (wait[m.id]) wait[m.id](m.result); };
const js = async (expression) => { const id = ++n; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); const r = await new Promise((ok) => { wait[id] = ok; }); return r.exceptionDetails ? 'EXC ' + JSON.stringify(r.exceptionDetails) : r.result.value; };
const nap = (s) => new Promise((r) => setTimeout(r, s * 1000));
const say = async (t, e) => console.log(t, '=>', await js(e));
await say('route', `document.getElementById('route').textContent + ' | dot ' + document.getElementById('route-dot').className + ' | hint ' + document.getElementById('hint').textContent + ' ' + innerWidth + 'x' + innerHeight + ' ' + navigator.userAgent`);
if (process.argv[2] === 'after') process.exit(0);
await say('mic', `navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).then(s=>{const t=s.getTracks()[0];const r=t.label+' '+JSON.stringify(t.getSettings());t.stop();return r},e=>String(e))`);
await say('net', `fetch('https://example.com').then(()=>'REACHED',e=>'blocked '+e)`);
for (const f of ['MP3', 'WAV + PNG']) {
  await js(`document.getElementById('record').click()`); await nap(6);
  await js(`document.getElementById('record').click()`); await nap(2);
  await say('popup', `document.getElementById('popup').hidden + ' ' + document.getElementById('popup').textContent`);
  await js(`[...document.querySelectorAll('#popup button')].find(b=>b.textContent==='${f}').click()`);
  await js(`document.querySelector('#popup button.save').click()`); await nap(12);
  await say('toast', `document.getElementById('toast').textContent`);
}
await say('copy', `navigator.clipboard.writeText('x').then(()=>'ok',e=>String(e))`);
await js(`document.getElementById('menu').click()`); await nap(1);
await say('sheet open', `!document.getElementById('sheet').hidden`);
const { execSync } = await import('node:child_process'); execSync('adb shell input keyevent 4'); await nap(1);
await say('sheet closed by back', `document.getElementById('sheet').hidden`);
await say('settings button', `(document.getElementById('menu').click(), [...document.querySelectorAll('#sheet button')].map(b=>b.textContent).join('/'))`);
await js(`[...document.querySelectorAll('#sheet button')].find(b=>/save|export|file/i.test(b.textContent))?.click()`); await nap(3);
execSync('adb shell input keyevent 4');
process.exit(0);
