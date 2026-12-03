// Support for golden-digest.spec.ts: where the expected files live, how a digest is turned into
// a stable hash and a readable summary, and the one place that is allowed to write them.
//
// A golden file recorded from the code under test freezes what the engine does today. It does not
// prove that Word would show or save the same thing.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDocxEditor, type DocxEditorInstance } from '@ronn/docx-engine/editor';
import {
  diffSemanticDigests,
  readOoxmlPackage,
  semanticDigest,
  type DigestDifference,
  type SemanticDigest,
} from '@ronn/docx-engine/store';
import { expect } from 'vitest';
import {
  readFixture,
  runScenario,
  TYPED,
  type Fixture,
  type ScenarioResult,
} from './behavior-support';

/** Directory of the expected files, relative to the workspace root (the runner's cwd). */
export const EXPECTED_DIRECTORY = 'projects/ngx-docx/src/behavior/expected';

/**
 * Fixtures whose whole digest is small enough to store and review as JSON. The other fixtures
 * (sample 439 KB, clipboard-rich 420 KB) store a SHA-256 and a readable summary instead.
 */
export const FULL_DIGEST_FIXTURES: readonly string[] = [
  'yu-mincho-punctuation',
  'unsupported-canvas',
  'unsupported-chart',
];

/** How many paragraphs a summary lists, and how long each listed text may be. */
const SUMMARY_PARAGRAPH_LIMIT = 10;
const SUMMARY_TEXT_LIMIT = 120;

/** The name a failing assertion shows, so a failure names the fixture. */
export const goldenLabel = (fixture: Fixture): string => `golden "${fixture.name}"`;

/** True only when the caller asked for regeneration with the exact value `UPDATE_GOLDEN=1`. */
export const isUpdateRequested = (): boolean => process.env['UPDATE_GOLDEN'] === '1';

export interface DigestSummary {
  /** Paragraphs in the main document part, tables and content controls included. */
  readonly paragraphCount: number;
  /** `w:tbl` elements in the main document part, nested tables included. */
  readonly tableCount: number;
  /** Text of the first paragraphs, cut to a fixed length. */
  readonly firstParagraphs: readonly string[];
}

export interface HashedGolden {
  /** SHA-256 of {@link canonicalJson} of the digest, in lower-case hexadecimal. */
  readonly sha256: string;
  readonly summary: DigestSummary;
}

/** JSON with object keys sorted, so the text does not depend on how the digest was built. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== 'object') return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

export const sha256Of = (text: string): string => createHash('sha256').update(text).digest('hex');

const TABLE_STRUCTURE_ENTRY = /^\S+ tbl(\(|$)/;

export function summarize(digest: SemanticDigest): DigestSummary {
  const story = digest.stories[0];
  if (!story) throw new Error('the digest has no story');
  return {
    paragraphCount: story.paragraphs.length,
    tableCount: story.structure.filter((entry) => TABLE_STRUCTURE_ENTRY.test(entry)).length,
    firstParagraphs: story.paragraphs
      .slice(0, SUMMARY_PARAGRAPH_LIMIT)
      .map((paragraph) => paragraph.text.slice(0, SUMMARY_TEXT_LIMIT)),
  };
}

export function hashedGoldenOf(digest: SemanticDigest): HashedGolden {
  return { sha256: sha256Of(canonicalJson(digest)), summary: summarize(digest) };
}

const expectedFileName = (fixture: Fixture): string =>
  FULL_DIGEST_FIXTURES.includes(fixture.name)
    ? `${fixture.name}.digest.json`
    : `${fixture.name}.summary.json`;

const expectedFile = (fixture: Fixture): string =>
  join(process.cwd(), EXPECTED_DIRECTORY, expectedFileName(fixture));

/** Reads an expected file, or fails with the command that creates it. */
export function readExpected<T>(fixture: Fixture): T {
  const file = expectedFile(fixture);
  if (!existsSync(file)) {
    throw new Error(
      `${goldenLabel(fixture)}: no expected file at ${EXPECTED_DIRECTORY}. ` +
        'Generate it with UPDATE_GOLDEN=1 (see the header of golden-digest.spec.ts).'
    );
  }
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

/**
 * The only writer. It refuses unless {@link isUpdateRequested} is true, so a normal run cannot
 * change an expectation even if a test calls it by mistake.
 */
export function writeExpected(fixture: Fixture, digest: SemanticDigest): void {
  if (!isUpdateRequested()) {
    throw new Error(
      `${goldenLabel(fixture)}: refusing to write an expected file without UPDATE_GOLDEN=1`
    );
  }
  mkdirSync(join(process.cwd(), EXPECTED_DIRECTORY), { recursive: true });
  const content = FULL_DIGEST_FIXTURES.includes(fixture.name) ? digest : hashedGoldenOf(digest);
  writeFileSync(expectedFile(fixture), `${JSON.stringify(content, null, 2)}\n`, 'utf8');
}

/**
 * A paragraph that had no `w14:paraId` gets one when the engine saves it. This is the engine's
 * managed identity (see `ParagraphDigest.paraId`), so it is a known normalization, not a loss.
 * It is NOT hidden: the round-trip test fails on every other difference.
 */
export const isParaIdMint = (difference: DigestDifference): boolean =>
  difference.path.endsWith('.paraId') &&
  difference.before === 'null' &&
  /^"[0-9A-F]{8}"$/.test(difference.after);

/** Opens `bytes` as a package and digests every part that has a tree, in part-name order. */
export function digestOfPackage(bytes: Uint8Array, description: string): SemanticDigest {
  const reopened = readOoxmlPackage(bytes);
  if (!reopened.ok) throw new Error(`${description} did not open: ${reopened.reason}`);
  const parts = [...reopened.package.parts.values()].sort((a, b) => a.name.localeCompare(b.name));
  return semanticDigest(parts);
}

/** Runs `work` against a real engine instance that is attached to a host element, then cleans up. */
async function withAttachedEditor<T>(
  fixture: Fixture,
  work: (editor: DocxEditorInstance) => Promise<T>
): Promise<T> {
  const editor = createDocxEditor({ document: readFixture(fixture) });
  const host = document.createElement('div');
  document.body.appendChild(host);
  editor.attach(host);
  try {
    return await work(editor);
  } finally {
    editor.destroy();
    host.remove();
  }
}

/** The shared scenario (type, bold, save, undo) on one fixture, with the bare engine. */
export const runEditScenario = (fixture: Fixture): Promise<ScenarioResult> =>
  withAttachedEditor(fixture, (editor) => runScenario(editor));

/** Opens the fixture and saves it at once, with no edit. Returns the saved bytes. */
export const saveWithoutEdit = (fixture: Fixture): Promise<Uint8Array> =>
  withAttachedEditor(fixture, async (editor) => new Uint8Array(await editor.save()));

/** The differences between the fixture's own digest and the digest of its open-then-save bytes. */
export async function roundTripDifferences(fixture: Fixture): Promise<DigestDifference[]> {
  const before = digestOfPackage(
    new Uint8Array(readFixture(fixture)),
    `${fixture.name} (original)`
  );
  const saved = await saveWithoutEdit(fixture);
  const after = digestOfPackage(saved, `${fixture.name} (saved)`);
  return diffSemanticDigests(before, after);
}

const WORDML_2010_NAMESPACE = 'http://schemas.microsoft.com/office/word/2010/wordml';
const MINTED_ID_ATTRIBUTES = new RegExp(
  `\\["${WORDML_2010_NAMESPACE}","paraId","[0-9A-F]{8}"\\](,\\["${WORDML_2010_NAMESPACE}","textId","[0-9A-F]{8}"\\])?`,
  'g'
);

/**
 * The same minting, one level down: a paragraph inside a drawing text box is kept as generic
 * structure, and the save gives it `w14:paraId` and `w14:textId`. A difference counts only when
 * removing those two attributes from the saved value gives exactly the original value, so any other
 * change in the same subtree is still reported.
 */
export const isNestedParaIdMint = (difference: DigestDifference): boolean => {
  if (!difference.path.endsWith('.genericStructure')) return false;
  const before = JSON.parse(difference.before) as string[];
  const after = JSON.parse(difference.after) as string[];
  return (
    before.length === after.length &&
    after.every((entry, index) => entry.replace(MINTED_ID_ATTRIBUTES, '') === before[index])
  );
};

/** The round-trip differences that are not paraId minting. Empty means nothing else changed. */
export const unexplainedDifferences = (
  differences: readonly DigestDifference[]
): DigestDifference[] =>
  differences.filter((difference) => !isParaIdMint(difference) && !isNestedParaIdMint(difference));

/** Asserts that the scenario put its typed text at the start of the first paragraph. */
export function expectTypedTextFirst(fixture: Fixture, digest: SemanticDigest): void {
  const firstText = digest.stories[0]?.paragraphs[0]?.text ?? '';
  expect(
    firstText.startsWith(TYPED),
    `${goldenLabel(fixture)}: first paragraph is "${firstText.slice(0, 40)}"`
  ).toBe(true);
}

/**
 * Compares the digest with the stored expectation, or, when `UPDATE_GOLDEN=1`, writes the
 * expectation. Small fixtures compare the whole digest; large ones compare the readable summary
 * first (so a difference is visible) and then the hash.
 */
export function expectGolden(fixture: Fixture, digest: SemanticDigest): void {
  if (isUpdateRequested()) {
    writeExpected(fixture, digest);
    return;
  }
  const label = goldenLabel(fixture);
  const file = expectedFileName(fixture);
  if (FULL_DIGEST_FIXTURES.includes(fixture.name)) {
    const actual = JSON.parse(JSON.stringify(digest)) as unknown;
    expect(actual, `${label}: digest differs from expected/${file}`).toEqual(
      readExpected<unknown>(fixture)
    );
    return;
  }
  const expected = readExpected<HashedGolden>(fixture);
  const actual = hashedGoldenOf(digest);
  expect(actual.summary, `${label}: summary differs from expected/${file}`).toEqual(
    expected.summary
  );
  expect(actual.sha256, `${label}: digest hash differs from expected/${file}`).toBe(
    expected.sha256
  );
}
