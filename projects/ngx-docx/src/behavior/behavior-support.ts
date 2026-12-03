// Shared support for the behavior tier: fixtures, a settle helper, and one scenario that runs the same
// commands through the component and through the bare engine.
//
// The behavior tier runs the REAL engine (no fake) under jsdom, without zone.js, so it covers the
// zoneless mode only. See test-setup-behavior.ts for why.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DocxEditorInstance } from '@ronn/docx-engine/editor';
import { readOoxmlPackage, semanticDigest, type SemanticDigest } from '@ronn/docx-engine/store';

/** A DOCX fixture the behavior tier opens. */
export interface Fixture {
  /** Stable name; also the name of the expected-digest file. */
  readonly name: string;
  /** Path relative to the workspace root. */
  readonly path: string;
  /** What the file is chosen to exercise, from `tools/inspect-docx.mjs`. */
  readonly covers: string;
}

export const FIXTURES: readonly Fixture[] = [
  {
    name: 'sample',
    path: 'projects/demo/public/sample.docx',
    covers:
      'tables, lists, images, fields, content controls, hyperlinks, right-to-left runs, headers and footers, footnotes, sections',
  },
  {
    name: 'clipboard-rich',
    path: 'packages/engine/src/store/__tests__/fixtures/clipboard-rich.docx',
    covers:
      'the same kinds as sample without right-to-left runs (tables, lists, images, fields, content controls, headers and footers, footnotes)',
  },
  {
    name: 'yu-mincho-punctuation',
    path: 'packages/engine/src/layout/__tests__/fixtures/yu-mincho-punctuation.docx',
    covers: 'one paragraph of Japanese text with punctuation',
  },
  {
    name: 'unsupported-canvas',
    path: 'packages/engine/src/output/__tests__/fixtures/unsupported-canvas.docx',
    covers: 'a drawing canvas the engine does not render',
  },
  {
    name: 'unsupported-chart',
    path: 'packages/engine/src/output/__tests__/fixtures/unsupported-chart.docx',
    covers: 'a chart the engine does not render',
  },
];

export function readFixture(fixture: Fixture): ArrayBuffer {
  const bytes = readFileSync(join(process.cwd(), fixture.path));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const sleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * How long the page count must stay unchanged before it counts as final.
 *
 * The engine offers no public "layout is done" signal (`busy()` is internal to the surface), and
 * `ready` and `isOpening` do not mean it either. Measured on `sample.docx` under jsdom (2026-12-02,
 * `test-behavior` target): 0 pages (open), then 3 pages from 2.5 s, then 31 pages from 7 s. The
 * 3-page plateau lasted about 4.5 s. A window shorter than that plateau reads 3 and is wrong, so
 * this is longer than it. It is a heuristic: a slower machine or a longer document could pause
 * longer, and then the result is wrong and nothing here would say so.
 */
export const SETTLE_QUIET_MS = 6000;

/**
 * Wait until the engine has opened the document AND its page count has stayed unchanged for
 * `quietMs`. Returns the final page count.
 */
export async function settle(
  read: () => { page: { total: number }; isOpening?: boolean },
  { quietMs = SETTLE_QUIET_MS, intervalMs = 200, timeoutMs = 90000 } = {}
): Promise<number> {
  const started = Date.now();
  let last = -1;
  let stableSince = Date.now();
  while (Date.now() - started < timeoutMs) {
    await sleep(intervalMs);
    const snapshot = read();
    const total = snapshot.page.total;
    if (total !== last || snapshot.isOpening) {
      last = total;
      stableSince = Date.now();
    } else if (total > 0 && Date.now() - stableSince >= quietMs) {
      return total;
    }
  }
  throw new Error(`the page count did not settle within ${timeoutMs} ms (last read: ${last})`);
}

/** What one run of the scenario produced, in a form two runs can be compared on. */
export interface ScenarioResult {
  readonly pages: number;
  readonly paragraphCount: number;
  readonly firstParagraphText: string;
  readonly boldAfterFormat: boolean | undefined;
  readonly canUndoAfterEdit: boolean;
  readonly canUndoAfterUndo: boolean;
  readonly textAfterUndo: string;
  readonly savedBytes: number;
  readonly digest: SemanticDigest;
  readonly mainDocumentXml: string;
}

/** The text the scenario types. Distinct, so it cannot be mistaken for fixture content. */
export const TYPED = 'NGX-DOCX';

const textOf = (editor: DocxEditorInstance, blockId: string): string => {
  const paragraph = editor.getParagraphs().find((candidate) => candidate.blockId === blockId);
  return paragraph?.text ?? '';
};

/**
 * One scenario, written once, run against an engine instance that is already attached and settled:
 * type text at the start of the first paragraph, make it bold, save, then undo both edits.
 *
 * Both the component test and the bare-engine test call this function. That is the point of the
 * tier: the two paths differ only in who created the instance, so any difference in the result is
 * a difference the adapter introduced.
 */
export async function runScenario(editor: DocxEditorInstance): Promise<ScenarioResult> {
  const pages = await settle(() => editor.snapshot());
  const first = editor.getParagraphs()[0];
  if (!first) throw new Error('the fixture has no paragraph');

  const caret = { paragraphId: first.blockId, offset: 0 };
  const selected = editor.exec({ type: 'setSelection', range: { anchor: caret, head: caret } });
  if (!selected.ok) throw new Error(`setSelection refused: ${selected.code}`);

  const typed = editor.exec({ type: 'insertText', text: TYPED });
  if (!typed.ok) throw new Error(`insertText refused: ${typed.code}`);

  const range = {
    anchor: { paragraphId: first.blockId, offset: 0 },
    head: { paragraphId: first.blockId, offset: TYPED.length },
  };
  editor.exec({ type: 'setSelection', range });
  const formatted = editor.exec({ type: 'applyFormatting', marks: { bold: true } });
  if (!formatted.ok) throw new Error(`applyFormatting refused: ${formatted.code}`);
  const boldAfterFormat = editor.snapshot().formatting?.bold;
  const canUndoAfterEdit = editor.snapshot().canUndo === true;
  const firstParagraphText = textOf(editor, first.blockId);

  const bytes = new Uint8Array(await editor.save());
  const reopened = readOoxmlPackage(bytes);
  if (!reopened.ok) throw new Error(`the saved bytes did not reopen: ${reopened.reason}`);
  const main = reopened.package.parts.get(reopened.package.mainDocumentPart);
  if (!main) throw new Error('the saved package has no main document part');
  const { serializeOoxmlPart } = await import('@ronn/docx-engine/store');

  editor.exec({ type: 'undo' });
  editor.exec({ type: 'undo' });
  const textAfterUndo = textOf(editor, first.blockId);

  return {
    pages,
    paragraphCount: editor.getParagraphs().length,
    firstParagraphText,
    boldAfterFormat,
    canUndoAfterEdit,
    canUndoAfterUndo: editor.snapshot().canUndo === true,
    textAfterUndo,
    savedBytes: bytes.byteLength,
    digest: semanticDigest([main]),
    mainDocumentXml: serializeOoxmlPart(main),
  };
}
