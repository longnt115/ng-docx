// Reads how the page count and the painted node count of the demo move over time.
// Question it answers: is "10 pages" final, or is layout still running when a probe reads?
//
// Usage: node tools/probe-pages.mjs <dist-dir> <label>
// Opens a browser: run it only with the owner's permission. Needs CHROME_PATH and PLAYWRIGHT_ENTRY.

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
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
    file = path.join(dist, 'index.html');
  response.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(base);
await page.waitForFunction(() => globalThis.__demo?.counters().ready >= 1, null, {
  timeout: 30000,
});

const samples = [];
const started = Date.now();
for (const waitMs of [0, 500, 1000, 2000, 4000, 8000, 15000]) {
  const remaining = waitMs - (Date.now() - started);
  if (remaining > 0) await page.waitForTimeout(remaining);
  samples.push({
    atMs: Date.now() - started,
    ...(await page.evaluate(() => {
      const snapshot = globalThis.__demo.component().snapshot();
      const pages = document.querySelectorAll('[data-page-index], .docx-page, [data-page]');
      return {
        total: snapshot.page.total,
        current: snapshot.page.current,
        isOpening: snapshot.isOpening ?? null,
        zoom: snapshot.zoom ?? null,
        zoomMode: snapshot.zoomMode ?? null,
        pageElements: pages.length,
        paragraphNodes: document.querySelectorAll('[data-paragraph-id]').length,
        viewport: { w: window.innerWidth, h: window.innerHeight },
        scroller: (() => {
          const el = document.querySelector('.docx-editor__scroll-container');
          return el
            ? {
                client: [el.clientWidth, el.clientHeight],
                scroll: [el.scrollWidth, el.scrollHeight],
              }
            : null;
        })(),
      };
    })),
  });
}

console.log(JSON.stringify({ label, samples }, null, 2));
await browser.close();
server.close();
