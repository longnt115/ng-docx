// Drives the built demo app in Chromium and prints evidence for the component bridge.
// It reads `window.__demo`, the probe hook that projects/demo/src/app/app.ts installs.
//
// Usage: node tools/probe-demo.mjs <dist-dir> <label>      e.g. dist/demo/browser zoneless
// Needs Playwright and a Chromium: set CHROME_PATH to an installed chrome executable.
// Run it only with the owner's permission: it opens a browser.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_ENTRY ?? 'playwright');

const dist = path.resolve(process.argv[2]);
const label = process.argv[3] ?? 'run';
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.docx': 'application/octet-stream',
  '.ico': 'image/x-icon',
};

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://x');
  let file = path.join(dist, decodeURIComponent(url.pathname));
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(dist, 'index.html');
  }
  response.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}/`;

const out = { label, console: [], pageErrors: [], failedRequests: [] };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type()))
    out.console.push(`${m.type()}: ${m.text().slice(0, 300)}`);
});
page.on('pageerror', (e) => out.pageErrors.push(String(e).slice(0, 300)));
page.on('requestfailed', (r) => out.failedRequests.push(r.url().replace(base, '/')));

await page.goto(base);
await page
  .waitForFunction(() => globalThis.__demo?.counters().ready >= 1, null, { timeout: 30000 })
  .catch(() => (out.neverReady = true));
await page.waitForTimeout(1500);

if (!out.neverReady) {
  const read = (fn) => page.evaluate(fn);

  out.afterLoad = await read(() => {
    const demo = globalThis.__demo;
    const snap = demo.component().snapshot();
    return {
      counters: demo.counters(),
      page: snap.page,
      openFailure: snap.openFailure ?? null,
      state: demo.component().state().page,
      hostClasses: document.querySelector('ng-docx-editor > div')?.className,
      paragraphNodes: document.querySelectorAll('[data-paragraph-id]').length,
    };
  });

  // 1. Typing reaches the engine, the `change` output, and the `state` signal.
  const first = page.locator('[data-paragraph-id]').first();
  await first.click();
  await page.keyboard.type('NG', { delay: 40 });
  await page.waitForTimeout(600);
  out.afterTyping = await read(() => {
    const demo = globalThis.__demo;
    return { counters: demo.counters(), stateHasPage: demo.component().state().page.total > 0 };
  });

  // 2. save() returns a zip.
  out.save = await read(async () => {
    const bytes = await globalThis.__demo.component().save();
    return {
      length: bytes?.byteLength ?? null,
      zip: bytes ? new Uint8Array(bytes).slice(0, 2).join(',') : null,
    };
  });

  // 3. An in-place input (zoom) must NOT recreate the engine: same instance, undo history intact.
  out.inPlace = await read(async () => {
    const demo = globalThis.__demo;
    const before = demo.component().getEditor();
    demo.setZoom(1.5);
    await new Promise((r) => setTimeout(r, 500));
    const after = demo.component().getEditor();
    return {
      sameInstance: before === after,
      zoom: after.snapshot().zoom ?? null,
      readyCount: demo.counters().ready,
    };
  });

  // 3b. Changing `mode` must apply in place and keep the undo history of the edits already made.
  out.modeInPlace = await read(async () => {
    const demo = globalThis.__demo;
    const before = demo.component().getEditor();
    const canUndoBefore = before.snapshot().canUndo === true;
    demo.setMode('edit');
    await new Promise((r) => setTimeout(r, 500));
    const after = demo.component().getEditor();
    const canUndoAfter = after.snapshot().canUndo === true;
    const undone = after.exec({ type: 'undo' });
    return {
      sameInstance: before === after,
      canUndoBefore,
      canUndoAfter,
      undoOk: undone.ok === true,
      readyCount: demo.counters().ready,
    };
  });

  // 3c. One edit must be delivered once. Two live subscriptions on one instance would double it.
  // (A leak from a destroyed instance cannot be observed here: destroy clears its handlers.)
  const deliveredOnce = async () => {
    const before = await read(() => globalThis.__demo.counters().changes);
    const target = page.locator('[data-paragraph-id]').first();
    await target.click();
    await page.keyboard.type('Q', { delay: 40 });
    await page.waitForTimeout(500);
    const after = await read(() => globalThis.__demo.counters().changes);
    return after - before;
  };
  out.deliveryBeforeRemount = await deliveredOnce();

  // 4. A new document value must REMOUNT: a new instance, and `ready` fires again.
  out.remount = await read(async () => {
    const demo = globalThis.__demo;
    const before = demo.component().getEditor();
    const bytes = await (await fetch('sample.docx')).arrayBuffer();
    demo.replaceDocument(bytes.slice(0));
    await new Promise((r) => setTimeout(r, 4000));
    const after = demo.component().getEditor();
    return {
      newInstance: before !== after && after !== null,
      beforeDestroyedFlagCheck: (() => {
        try {
          return before.snapshot().isLoading;
        } catch (e) {
          return String(e).slice(0, 80);
        }
      })(),
      readyCount: demo.counters().ready,
    };
  });

  out.deliveryAfterRemount = await deliveredOnce();

  // 5. A corrupt document must report `loadError` and leave the component alive.
  out.loadError = await read(async () => {
    const demo = globalThis.__demo;
    demo.replaceDocument(new Uint8Array([1, 2, 3, 4, 5]).buffer);
    await new Promise((r) => setTimeout(r, 3000));
    return { counters: demo.counters(), componentAlive: demo.component() !== undefined };
  });
}

console.log(JSON.stringify(out, null, 2));
await browser.close();
server.close();
