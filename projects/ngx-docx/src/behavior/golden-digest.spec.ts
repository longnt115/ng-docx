// Golden fixtures with a save-and-reopen digest, run on the REAL engine under jsdom (zoneless).
//
// Two checks per fixture:
//   1. Edit scenario: open the fixture, type text and make it bold (`runScenario`), save, reopen the
//      saved bytes, take the semantic digest of the main document part, and compare it with the file
//      in `./expected/`. Small fixtures store the whole digest (`<name>.digest.json`). Large ones store
//      a SHA-256 of the canonical digest plus a readable summary (`<name>.summary.json`).
//   2. Round trip: digest of the original fixture parts versus digest after an open and an immediate
//      save with NO edit. This needs no stored file. The expectation is "no differences".
//
// WHAT THESE GOLDENS DO NOT PROVE. An expected file is recorded from the code under test, so it only
// freezes what the engine does today. It does not prove that Word would save the same thing. The
// digest covers the main document part only, not styles, numbering, headers, or media. It also says
// nothing about page layout. Read a regenerated file before you commit it.
//
// REGENERATE the expected files (writes files; a normal run never writes):
//   PowerShell:  $env:UPDATE_GOLDEN = '1'; pnpm exec ng run ngx-docx:test-behavior --watch=false
//   Git Bash:    UPDATE_GOLDEN=1 pnpm exec ng run ngx-docx:test-behavior --watch=false
// Then run `pnpm exec prettier --write projects/ngx-docx/src/behavior/expected`, and review the diff.
// Only the exact value `UPDATE_GOLDEN=1` enables writing. While it is set, the golden tests write
// instead of compare, so they pass without checking anything.

import { describe, expect, it } from 'vitest';
import { FIXTURES } from './behavior-support';
import {
  expectGolden,
  expectTypedTextFirst,
  goldenLabel,
  roundTripDifferences,
  runEditScenario,
  unexplainedDifferences,
} from './golden-support';

const FIXTURE_TIMEOUT_MS = 120000;

describe('golden digest after an edit, save and reopen', () => {
  it.each([...FIXTURES])(
    '$name: the saved and reopened digest matches the stored expectation',
    async (fixture) => {
      const result = await runEditScenario(fixture);

      expectTypedTextFirst(fixture, result.digest);
      expectGolden(fixture, result.digest);
    },
    FIXTURE_TIMEOUT_MS
  );
});

describe('round trip without an edit', () => {
  it.each([...FIXTURES])(
    '$name: open then save changes nothing except minting missing paraIds',
    async (fixture) => {
      const differences = await roundTripDifferences(fixture);

      expect(
        unexplainedDifferences(differences),
        `${goldenLabel(fixture)}: the round trip changed the digest`
      ).toEqual([]);
    },
    FIXTURE_TIMEOUT_MS
  );
});
