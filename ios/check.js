/*
 * Run in the page by the iOS build, on a simulated phone: does the web view offer what the page
 * needs, and does a sound come out as a waterfall? Returns one line; "ok" is what the build looks for.
 */
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), wrong = [];
window.addEventListener('error', (e) => wrong.push(e.message));
window.addEventListener('unhandledrejection', (e) => wrong.push(String(e.reason)));

// Says why, when the page did not start.
if (!window.klankbeeld) await import(new URL('js/main.js', location.href)).catch((e) => { throw new Error('the page did not start: ' + e + ' ' + (e.stack || '')); });
const app = window.klankbeeld;

const microphone = await Promise.race([wait(8000).then(() => 'no answer'), navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => 'yes, ' + s.getAudioTracks()[0].label, (e) => e.name)]);

// Two seconds of a tone of 440 Hz.
const rate = 48000, n = 2 * rate, wav = new DataView(new ArrayBuffer(44 + 2 * n)), text = (at, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(at + i, s.charCodeAt(i)); };
text(0, 'RIFF'); wav.setUint32(4, 36 + 2 * n, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
wav.setUint32(24, rate, true); wav.setUint32(28, 2 * rate, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); text(36, 'data'); wav.setUint32(40, 2 * n, true);
for (let i = 0; i < n; i++) wav.setInt16(44 + 2 * i, 9000 * Math.sin(2 * Math.PI * 440 * i / rate), true);
app.openFile(new File([wav], 'tone.wav', { type: 'audio/wav' }));

let seconds = 0;
for (let i = 0; i < 40 && seconds < 1.5; i++) { await wait(250); seconds = app.file ? app.stage.take.end : 0; }
const fine = isSecureContext && !!window.AudioWorkletNode && seconds >= 1.5 && !wrong.length;
return [fine ? 'ok' : 'wrong', 'analysed ' + seconds.toFixed(1) + ' s', 'microphone: ' + microphone, 'wake lock: ' + !!navigator.wakeLock, 'errors: ' + (wrong.join(' | ') || 'none')].join(', ');
