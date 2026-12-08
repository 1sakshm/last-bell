import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';

const target = new URL(process.argv[2] ?? 'https://1sakshm.github.io/last-bell/');
if (!target.pathname.endsWith('/')) target.pathname += '/';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A wedged browser must fail loudly and quickly rather than hang a deploy pipeline.
const stage = { name: 'start' };
let chrome;
const watchdogSeconds = Number(process.env.LIVE_TIMEOUT_SECONDS ?? 300);
const watchdog = setTimeout(() => {
  console.error(`verify-live: timed out after ${watchdogSeconds}s during "${stage.name}"`);
  try { chrome?.kill('SIGTERM'); } catch { /* the browser is already gone */ }
  process.exit(1);
}, watchdogSeconds * 1000);
watchdog.unref?.();
const mark = (name) => { stage.name = name; console.log(`[verify-live] ${name}`); };
const get = async (url) => {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
};

// Verify the actual HTTP resources before launching the browser.
mark('fetching the deployed HTML, manifest, assets and credits');
const html = await (await get(target)).text();
if (!html.includes('id="app"')) throw new Error('Live HTML does not contain the game root');
const manifest = await (await get(new URL('assets/manifest.json', target))).json();
const entries = Object.entries(manifest).flatMap(([kind, group]) =>
  Object.entries(group).map(([key, entry]) => ({ id: `${kind}.${key}`, url: new URL(entry.url.replace(/^\/+/, ''), target) })),
);
if (entries.length < 20) throw new Error(`Expected a full live manifest, found ${entries.length} entries`);
await Promise.all(entries.map(async (entry) => {
  const response = await get(entry.url);
  const bytes = (await response.arrayBuffer()).byteLength;
  if (!bytes) throw new Error(`Empty live asset: ${entry.id}`);
}));
const credits = await (await get(new URL('CREDITS.md', target))).text();
if (!credits.includes('Zsky') || !credits.includes('OpenGameArt')) throw new Error('Live credits are stale or incomplete');

mark('launching headless Chrome');
const candidates = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
const executable = candidates.find((candidate) => fs.existsSync(candidate));
if (!executable) throw new Error('Set CHROME_BIN to a Chromium executable for live play verification');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lastbell-live-'));
chrome = spawn(executable, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });
let ws;
try {
  mark('waiting for the debugging port');
  let port;
  for (let attempt = 0; attempt < 150; attempt++) {
    const file = path.join(profile, 'DevToolsActivePort');
    if (fs.existsSync(file)) { port = fs.readFileSync(file, 'utf8').split('\n')[0]; break; }
    await sleep(100);
  }
  if (!port) throw new Error('Chromium did not expose a debugging port');
  mark('opening a tab and connecting');
  const newPage = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (!newPage.ok) throw new Error(`Could not create Chromium tab: ${newPage.status}`);
  const page = await newPage.json();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  const responses = [];
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const callbacks = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callbacks?.reject(new Error(message.error.message));
      else callbacks?.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args);
    else if (message.method === 'Network.responseReceived') responses.push({ url: message.params.response.url, status: message.params.response.status });
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id;
    pending.set(next, { resolve, reject });
    ws.send(JSON.stringify({ id: next, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result?.value;
  };
  const waitFor = async (expression, timeout = 45000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await evaluate(expression)) return;
      await sleep(200);
    }
    throw new Error(`Timed out: ${expression}`);
  };
  const click = async (selector) => {
    const point = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!point) throw new Error(`Missing click target: ${selector}`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  };
  const key = (code, type = 'keyDown') => send('Input.dispatchKeyEvent', { type, code, key: code.at(-1).toLowerCase() });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  mark('loading the live page');
  await send('Page.navigate', { url: target.href });
  await waitFor('Boolean(document.querySelector(".lb-ui canvas") && document.querySelector("[data-action=career]") && !document.querySelector(".lb-ui").classList.contains("lb-loading"))');
  const boot = await evaluate('({ canvas: !!document.querySelector("canvas"), diagnosticsExposed: typeof window.__lastbell !== "undefined" })');
  mark('playing a fight through the UI');
  await click('[data-action="quick"]');
  await waitFor('Boolean(!document.querySelector("[data-screen=select]").hidden)');
  await click('[data-action="fight"]');
  // Software-rendered CI browsers can run the walkout far slower than real time.
  await waitFor('document.querySelector(".lb-ui").dataset.phase !== "ready"', 20000);
  await waitFor('document.querySelector(".lb-ui").dataset.phase === "round" && !document.querySelector("[data-ref=hud]").hidden', 150000);
  await key('KeyW'); await sleep(500); await key('KeyW', 'keyUp');
  await key('KeyJ'); await sleep(80); await key('KeyJ', 'keyUp'); await sleep(300);
  const fight = await evaluate('({ hudVisible: !document.querySelector("[data-ref=hud]").hidden, clock: document.querySelector("[data-ref=timer]").textContent, keyboardInputDispatched: true })');
  if (process.env.LIVE_CAPTURE) {
    const capture = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.LIVE_CAPTURE, Buffer.from(capture.data, 'base64'));
  }
  mark('checking pause, settings, quit and credits');
  await key('KeyP');
  await waitFor('Boolean(!document.querySelector("[data-screen=pause]").hidden)');
  await click('[data-screen="pause"] [data-action="settings"]');
  await waitFor('Boolean(!document.querySelector("[data-screen=settings]").hidden)');
  await click('[data-screen="settings"] [data-action="close"]');
  await waitFor('Boolean(!document.querySelector("[data-screen=pause]").hidden)');
  await click('[data-screen="pause"] [data-action="quit"]');
  await waitFor('Boolean(!document.querySelector("[data-screen=title]").hidden)');
  await click('[data-action="credits"]');
  await waitFor('document.querySelector("[data-ref=creditsText]").textContent.includes("Zsky")');
  const liveAssetResponses = responses.filter((response) => new URL(response.url).pathname.startsWith(`${target.pathname}assets/`));
  const missingResponses = entries.filter((entry) => !responses.some((response) => new URL(response.url).pathname === entry.url.pathname));
  const result = {
    url: target.href, httpAssets: entries.length, boot, fight,
    creditsLoadedFromBase: true,
    browserAssetResponses: liveAssetResponses.length,
    browserAssetFailures: liveAssetResponses.filter((response) => response.status >= 400),
    assetsNotRequestedByBrowser: missingResponses.map((entry) => entry.id),
    errors,
  };
  mark('reporting');
  clearTimeout(watchdog);
  console.log(JSON.stringify(result, null, 2));
  if (boot.diagnosticsExposed || result.browserAssetFailures.length || missingResponses.length || errors.length) throw new Error('Live browser verification failed');
} finally {
  ws?.close();
  if (chrome.exitCode === null && chrome.signalCode === null) {
    chrome.kill('SIGTERM');
    await Promise.race([once(chrome, 'exit'), sleep(3000)]);
  }
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
