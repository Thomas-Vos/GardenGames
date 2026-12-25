// Maakt foto's van vaste plekken in het spel, met de Chrome die al op je computer staat.
//   npm run foto                          alle plekken, naar de map foto/
//   npm run foto -- tuin-start keuken     alleen deze plekken
//   npm run foto -- --uit /tmp/voor       naar een andere map
//   npm run foto -- --maat 1280x720       andere maat (standaard 1600x900)
//   npm run foto -- --meet                meet ook hoe lang één beeld duurt
//   npm run foto -- --vraag "a=1&b=2"     extra vragen in het adres van de pagina
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createServer } from 'vite';

const CHROME = process.env.CHROME ?? {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
}[process.platform] ?? 'google-chrome';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args.splice(at, 2)[1];
};
const out = resolve(option('uit', 'foto'));
const [width, height] = option('maat', '1600x900').split('x').map(Number);
const query = option('vraag', '');
const measureAt = args.indexOf('--meet');
const measures = measureAt >= 0;
if (measures) args.splice(measureAt, 1);

const server = await createServer({ logLevel: 'error', server: { port: 5400 + Math.floor(Math.random() * 500), hmr: false } });
await server.listen();
const base = server.resolvedUrls.local[0];

const profile = mkdtempSync(join(tmpdir(), 'garden-games-foto-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars',
  '--ignore-gpu-blocklist', '--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), 'about:blank',
], { stdio: 'ignore' });
let failed = false;

try {
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await wait(100);
    try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* Chrome start nog op. */ }
  }
  if (!port) throw new Error(`Chrome start niet: ${CHROME}. Zet de juiste plek in de variabele CHROME.`);
  const [page] = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(({ type }) => type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  let last = 0;
  const waiting = new Map();
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) waiting.get(id)?.(error ? Promise.reject(new Error(error.message)) : result);
    else if (method === 'Runtime.exceptionThrown') console.error('fout in de pagina:', params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    else if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) console.error(`${params.type}:`, params.args.map(({ value, description }) => value ?? description).join(' ').slice(0, 3000));
  });
  const send = (method, params = {}) => new Promise((done) => {
    waiting.set(++last, done);
    socket.send(JSON.stringify({ id: last, method, params }));
  });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${base}foto.html?${query}` });
  for (let i = 0; i < 300 && !(await run('Boolean(window.foto)')); i++) await wait(100);
  const names = args.length ? args : await run('foto.names');
  mkdirSync(out, { recursive: true });
  for (const name of names) {
    try {
      const start = performance.now();
      await run(`foto.show(${JSON.stringify(name)})`);
      const ready = Math.round(performance.now() - start);
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
      writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
      const cost = measures ? await run('foto.measure()') : null;
      console.log(name, `klaar in ${ready} ms`, cost ? `${cost.ms.toFixed(1)} ms per beeld, ${cost.calls} tekenopdrachten, ${Math.round(cost.triangles / 1000)}k driehoeken` : '');
    } catch (error) {
      failed = true;
      console.error(name, error.message);
    }
  }
  socket.close();
} finally {
  const closed = new Promise((done) => chrome.once('exit', done));
  chrome.kill();
  await closed;
  await server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
