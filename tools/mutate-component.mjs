// Throwaway: apply one deliberate defect to the component, run the unit suite, restore the file.
// A suite that stays green under a defect it claims to cover does not prove what it claims.
//
// Usage: node tools/mutate-component.mjs            (runs every mutation, prints which tests failed)
// The component file is restored after each mutation, even when the run fails.

import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const file = join(root, 'projects/ngx-docx/src/lib/ng-docx-editor.ts');
const backup = join(root, 'node_modules/.cache/ng-docx-editor.ts.mutation-backup');
const original = readFileSync(file, 'utf8');
copyFileSync(file, backup);

const mutations = [
  [
    'no coalescing (read the state once per event)',
    'if (pending) return;\n        pending = true;\n        queueMicrotask(publish);',
    'queueMicrotask(publish);',
  ],
  [
    'destroy before detach',
    'instance.detach();\n        instance.destroy();',
    'instance.destroy();\n        instance.detach();',
  ],
  [
    'author applied again on creation (no applied guard)',
    'if (!instance || author === this.applied.author) return;',
    'if (!instance) return;',
  ],
  [
    'document change applies in place instead of remounting',
    'if (document !== this.createdFor) untracked(() => this.createInstance(document));',
    'void document;',
  ],
  [
    'ready emitted on every publish',
    'if (!readyEmitted && !snapshot.isOpening && failure === null) {',
    'if (!snapshot.isOpening && failure === null) {',
  ],
  [
    'loadError emitted on every publish',
    'if (failure !== null && failure !== lastFailure) this.loadError.emit(failure);',
    'if (failure !== null) this.loadError.emit(failure);',
  ],
  // `zone.run` keeps the callback and its shape, so only WHERE the engine is created changes.
  [
    'engine created inside the zone',
    'this.zone.runOutsideAngular(() => {\n      // No `container`',
    'this.zone.run(() => {\n      // No `container`',
  ],
];

// Optional filter: node tools/mutate-component.mjs "inside the zone"
const only = process.argv[2];
if (only)
  mutations.splice(0, mutations.length, ...mutations.filter(([name]) => name.includes(only)));

const results = [];
try {
  for (const [name, from, to] of mutations) {
    if (from === to) continue;
    if (!original.includes(from)) {
      results.push({ name, outcome: 'SKIPPED: the text to change was not found' });
      continue;
    }
    writeFileSync(
      file,
      original.replace(from, () => to)
    );
    let output = '';
    try {
      output = execSync('pnpm exec ng test ngx-docx --watch=false', {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 240000,
      });
    } catch (error) {
      output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    }
    const clean = output.replace(/\x1b\[[0-9;]*m/g, '');
    const failed = [...clean.matchAll(/FAIL\s+ngx-docx\s+\S+ > (.+)/g)].map((m) => m[1].trim());
    const summary = clean.match(/Tests\s+(.+)/)?.[1] ?? 'no summary';
    results.push({
      name,
      caught: failed.length > 0,
      summary,
      failed: [...new Set(failed)].slice(0, 6),
    });
  }
} finally {
  writeFileSync(file, original);
}
console.log(JSON.stringify(results, null, 2));
