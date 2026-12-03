// Checks that the built engine can be bundled the way an Angular application with `zone.js` bundles it.
//
// The Angular application builder turns off native async/await when `zone.js` is in the polyfills
// (`getFeatureSupport` sets `'async-await': false`), and esbuild cannot downlevel a top-level
// `await`. A module-level `await` anywhere in the engine's ESM output therefore breaks the build of
// every zone-based Angular app. Ticket "Engine top-level await under Zone.js" removes the one that
// came from the inlined harfbuzzjs module. This script is the regression guard for it.
//
// It runs esbuild on the built `dist/*.js` entries with the same two settings that matter and reports
// every "Top-level await is not available" error.
//
// Usage: node tools/check-zone-bundle.mjs        (build the engine first: pnpm --filter @ronn/docx-engine exec tsup)

import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const engineDir = join(root, 'packages', 'engine');
const engineDist = join(engineDir, 'dist');

// esbuild is not a dependency of this repository on its own. The engine build (`tsup`) brings it,
// so resolve it the way tsup does instead of relying on a hoisted copy.
const fromEngine = createRequire(join(engineDir, 'package.json'));
const esbuildEntry = createRequire(fromEngine.resolve('tsup/package.json')).resolve('esbuild');
const { build } = await import(pathToFileURL(esbuildEntry).href);
if (!existsSync(engineDist)) {
  console.error(`check-zone-bundle: ${engineDist} does not exist. Build the engine first.`);
  process.exit(2);
}

// The published ESM entries: top-level `*.js` files of dist, one per subpath. Shared chunks are reached
// through them.
const entries = readdirSync(engineDist)
  .filter((name) => name.endsWith('.js') && !name.startsWith('chunk-') && !name.startsWith('dist-'))
  .map((name) => join(engineDist, name));

const result = await build({
  entryPoints: entries,
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  // The Angular builder's default browser targets all support top-level await natively. The
  // failure comes from the disabled async-await feature, which is what Zone.js needs.
  target: ['chrome111', 'edge111', 'firefox112', 'safari16.4'],
  supported: { 'async-await': false },
  splitting: true,
  outdir: 'out',
  logLevel: 'silent',
  // Dependencies are not under test, only the engine's own output and what it inlines.
  packages: 'external',
}).catch((error) => error);

const errors = (result.errors ?? []).map((error) => ({
  text: error.text,
  file: error.location?.file,
  line: error.location?.line,
}));
const topLevelAwait = errors.filter((error) => /top-level await/i.test(error.text));

console.log(
  JSON.stringify({
    entries: entries.length,
    errors: errors.length,
    topLevelAwait: topLevelAwait.length,
  })
);
for (const error of topLevelAwait) console.log(`  ${error.file}:${error.line}  ${error.text}`);
for (const error of errors.filter((e) => !topLevelAwait.includes(e)).slice(0, 5)) {
  console.log(`  other: ${error.text}`);
}
process.exit(errors.length === 0 ? 0 : 1);
