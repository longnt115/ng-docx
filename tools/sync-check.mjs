// Compares the vendored engine with its source commit, and reports what differs beyond the rename.
//
// The vendored engine is an independent fork (ADR 0001). Upstream fixes do not arrive by
// themselves, so once per upstream release the owner (or an agent) runs this by hand and decides
// what to take. See packages/engine/CHANGES.md for the routine.
//
// What "differs" means here:
//   - A file identical to the source                      -> expected.
//   - A file that differs only by the package rename       -> expected (tools/rename-engine.mjs).
//   - A file that differs in any other way, or exists on one side only
//                                                          -> a PROJECT CHANGE. It must be named
//                                                             in packages/engine/CHANGES.md.
//
// Usage:
//   node tools/sync-check.mjs --upstream <path-to-upstream-clone> [--commit <sha>]
//   node tools/sync-check.mjs --upstream ... --check     exit 1 when a change is not listed
//
// The upstream clone is read with `git archive`, so the working tree there is never touched and the
// checkout does not need to be on the source commit.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_COMMIT = '4b8c345b0854c9a65ca7085b11e0fc718bd3a836'; // @docx-editor.dev/core 2.41.1
const OLD_NAME = '@docx-editor.dev/core';
const NEW_NAME = '@ronn/docx-engine';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const engineDir = join(root, 'packages', 'engine');
const changesFile = join(engineDir, 'CHANGES.md');

const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}
const upstream = option('--upstream');
const commit = option('--commit') ?? DEFAULT_COMMIT;
const checkOnly = args.includes('--check');

if (!upstream) {
  console.error('sync-check: --upstream <path-to-upstream-clone> is required.');
  console.error(
    'The vendored engine keeps no git link to upstream (ADR 0001), so the clone is supplied by hand.'
  );
  process.exit(2);
}

function* walk(directory, base = '') {
  for (const entry of readdirSync(join(directory, base))) {
    const rel = join(base, entry);
    if (statSync(join(directory, rel)).isDirectory()) yield* walk(directory, rel);
    else yield rel;
  }
}

// 1. Extract the source directory at the commit into a temporary directory.
const work = mkdtempSync(join(tmpdir(), 'ngx-docx-sync-'));
const sourceDir = work; // `git archive packages/core` extracted with --strip-components=2
try {
  // `tar` runs with the work directory as its cwd and a relative archive name. GNU tar reads
  // "C:\..." as host:path, so a Windows absolute path must never reach its command line.
  // `-c core.autocrlf=false`: on a machine with core.autocrlf=true (the Git for Windows default),
  // `git archive` writes CRLF into the archive, so the whole copy would differ from the stored
  // blobs. The vendored files are LF, like upstream (`.prettierrc` has endOfLine: lf).
  const archive = execFileSync(
    'git',
    ['-c', 'core.autocrlf=false', '-C', upstream, 'archive', commit, 'packages/core'],
    { maxBuffer: 1024 * 1024 * 1024 }
  );
  writeFileSync(join(work, 'source.tar'), archive);
  execFileSync('tar', ['-x', '-f', 'source.tar', '--strip-components=2'], {
    cwd: work,
    stdio: 'inherit',
  });
  rmSync(join(work, 'source.tar'));

  // 2. Compare packages/core/src with packages/engine/src.
  const sourceRoot = join(sourceDir, 'src');
  const vendoredRoot = join(engineDir, 'src');
  const sourceFiles = new Set(walk(sourceRoot));
  const vendoredFiles = new Set(walk(vendoredRoot));
  const identical = [];
  const renamed = [];
  const changes = [];

  for (const rel of sourceFiles) {
    if (!vendoredFiles.has(rel)) {
      changes.push({ path: `src/${rel.split('\\').join('/')}`, kind: 'removed' });
      continue;
    }
    const before = readFileSync(join(sourceRoot, rel));
    const after = readFileSync(join(vendoredRoot, rel));
    if (before.equals(after)) {
      identical.push(rel);
      continue;
    }
    const expected = Buffer.from(before.toString('utf8').split(OLD_NAME).join(NEW_NAME));
    if (expected.equals(after)) renamed.push(rel);
    else changes.push({ path: `src/${rel.split('\\').join('/')}`, kind: 'edited' });
  }
  for (const rel of vendoredFiles) {
    if (!sourceFiles.has(rel)) {
      changes.push({ path: `src/${rel.split('\\').join('/')}`, kind: 'added' });
    }
  }

  // 3. Every project change must be named in CHANGES.md.
  const changesText = readFileSync(changesFile, 'utf8');
  const unlisted = changes.filter((change) => !changesText.includes(change.path.split('/').at(-1)));

  console.log(
    `source ${commit.slice(0, 12)}: ${sourceFiles.size} files; identical ${identical.length}, ` +
      `renamed ${renamed.length}, project changes ${changes.length}`
  );
  for (const change of changes) console.log(`  ${change.kind.padEnd(8)} ${change.path}`);
  if (unlisted.length > 0) {
    console.log(`\nNOT listed in packages/engine/CHANGES.md (${unlisted.length}):`);
    for (const change of unlisted) console.log(`  ${change.path}`);
    if (checkOnly) process.exitCode = 1;
  } else if (changes.length > 0) {
    console.log('\nEvery project change is listed in packages/engine/CHANGES.md.');
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
