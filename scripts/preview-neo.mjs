// Local visual verification against an isolated Edge debugging profile. Sign in there first: it photographs your own fund.
import { writeFile, mkdir } from 'node:fs/promises';
const tabs = await fetch('http://127.0.0.1:9225/json').then(r => r.json());
const target = tabs.find(t => t.type === 'page' && t.url.startsWith('http://127.0.0.1:5173'));
if (!target) throw new Error('Open the local app in the isolated preview browser first.');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let sequence = 0; const pending = new Map(); const errors = [];
socket.addEventListener('message', e => {
  const value = JSON.parse(e.data);
  if (value.method === 'Runtime.exceptionThrown') errors.push(value.params.exceptionDetails.text + ': ' + value.params.exceptionDetails.exception?.description);
  const item = pending.get(value.id);
  if (item) { pending.delete(value.id); value.error ? item.reject(value.error) : item.resolve(value.result); }
});
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = expression => send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await evaluate("localStorage.setItem('kollyan-theme','light'); location.reload()");
await pause(1800);
await mkdir('artifacts', { recursive: true });
async function snapshot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(`artifacts/${name}.png`, Buffer.from(data, 'base64'));
  const layout = await evaluate('({width: innerWidth, contentWidth: document.documentElement.scrollWidth, headings: [...document.querySelectorAll("h1")].map(e=>e.textContent)})');
  console.log(name, JSON.stringify(layout.result.value));
}
await snapshot('neo-desktop-light');
await evaluate("localStorage.setItem('kollyan-theme','dark'); location.reload()"); await pause(1200);
await snapshot('neo-desktop-dark');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await pause(600); await snapshot('neo-mobile-dark');
await evaluate("document.querySelector('.contributions-panel').scrollIntoView({block: 'start'})"); await pause(300);
await snapshot('neo-mobile-families');
await evaluate('window.scrollTo(0,0)');
await evaluate("document.querySelector('button[aria-label=\"Open navigation\"]').click()"); await pause(200);
await evaluate("[...document.querySelectorAll('.nav-item')].find(e=>e.textContent==='Expense').click()"); await pause(800);
await snapshot('neo-mobile-expense');
await evaluate("[...document.querySelectorAll('button')].find(e=>e.textContent==='Record expense').click()"); await pause(500);
await snapshot('neo-mobile-form');
await evaluate("document.querySelector('button[aria-label=\"Close\"]').click()");
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await evaluate("window.revealEvents = []; document.addEventListener('asciireveal', e => window.revealEvents.push(e.detail.active))");
for (const page of ['Our families', 'Files & photos', 'Reports', 'Fund settings', 'Dashboard']) {
  await evaluate(`[...document.querySelectorAll('.nav-item')].find(e=>e.textContent===${JSON.stringify(page)}).click()`);
  await pause(650);
  const layout = await evaluate('({page: document.querySelector("h1")?.textContent, overflow: document.documentElement.scrollWidth > innerWidth})');
  console.log('Page check', JSON.stringify(layout.result.value));
}
console.log('ASCII reveal events:', JSON.stringify((await evaluate('window.revealEvents')).result.value));
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await evaluate("[...document.querySelectorAll('.nav-item')].find(e=>e.textContent==='Expense').click()");
await pause(500);
console.log('Reduced motion heading:', JSON.stringify((await evaluate('({text: document.querySelector("h1").textContent, color: getComputedStyle(document.querySelector("h1")).color, opacity: getComputedStyle(document.querySelector("h1")).opacity})')).result.value));
console.log('Browser exceptions:', JSON.stringify(errors));
socket.close();
