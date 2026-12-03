// Rewrites the engine's own package specifier after a copy from upstream.
//
//   @docx-editor.dev/core   ->   @ronn/docx-engine
//
// It touches the specifier text and nothing else, so a later diff against the source commit shows
// only this rename plus the changes listed in packages/engine/CHANGES.md. It must be safe to run
// again after every sync check: a second run changes no file.
//
// Scope, from the vendoring decision (ticket "Vendored engine rename and upstream sync"):
//   - every .ts file under packages/engine/src
//   - package.json, tsup.config.ts, tsconfig.json, tsconfig.api.json
// Not touched: @docx-editor.dev/i18n and @docx-editor.dev/fonts (a temporary npm link, see
// CHANGES.md), and the prose in README.md, CHANGELOG.md, and docs/ (those are upstream text).
//
// Usage: node tools/rename-engine.mjs [--check]
//   --check   change nothing; exit 1 when any file still holds the old name.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OLD_NAME = '@docx-editor.dev/core';
const NEW_NAME = '@ronn/docx-engine';

const engineRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'engine');
const CONFIG_FILES = ['package.json', 'tsup.config.ts', 'tsconfig.json', 'tsconfig.api.json'];
const checkOnly = process.argv.includes('--check');

function* sourceFiles(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (path.endsWith('.ts')) yield path;
  }
}

const files = [
  ...sourceFiles(join(engineRoot, 'src')),
  ...CONFIG_FILES.map((f) => join(engineRoot, f)),
];
const changed = [];

for (const file of files) {
  const before = readFileSync(file, 'utf8');
  if (!before.includes(OLD_NAME)) continue;
  changed.push(file);
  if (!checkOnly) writeFileSync(file, before.split(OLD_NAME).join(NEW_NAME));
}

const verb = checkOnly ? 'still hold the old name' : 'rewritten';
console.log(`${changed.length} file(s) ${verb}.`);
if (checkOnly && changed.length > 0) process.exit(1);
