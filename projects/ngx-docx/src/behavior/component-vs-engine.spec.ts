// Behavior tier: the component against the bare engine.
//
// For each fixture the same scenario (type, bold, save, reopen, undo twice) runs on the same file
// twice: on an instance from `createDocxEditor` attached to a plain `div`, and on the instance an
// `NgDocxEditorComponent` created. Any difference is something the adapter introduced.
//
// The engine is real. The tier runs zoneless only (see test-setup-behavior.ts).

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { diffSemanticDigests } from '@ronn/docx-engine/store';
import {
  FIXTURES,
  SETTLE_QUIET_MS,
  TYPED,
  readFixture,
  settle,
  type ScenarioResult,
} from './behavior-support';
import { mountComponent, runOnBareEngine, runOnComponent } from './component-vs-engine-support';

/** Two quiet windows for the two runs, plus the open and the save. */
const FIXTURE_TIMEOUT_MS = 4 * SETTLE_QUIET_MS + 120000;
const TEST_TIMEOUT_MS = 120000;

type ScalarField = Exclude<keyof ScenarioResult, 'digest' | 'mainDocumentXml'>;

const SCALAR_FIELDS: readonly ScalarField[] = [
  'pages',
  'paragraphCount',
  'firstParagraphText',
  'boldAfterFormat',
  'canUndoAfterEdit',
  'canUndoAfterUndo',
  'textAfterUndo',
  'savedBytes',
];

describe.each(FIXTURES)('component against bare engine on $name', (fixture) => {
  let bare: ScenarioResult;
  let viaComponent: ScenarioResult;

  beforeAll(async () => {
    // One after the other: two engines settling at once would slow each other down and bend the
    // quiet window that `settle` relies on.
    bare = await runOnBareEngine(readFixture(fixture));
    viaComponent = await runOnComponent(readFixture(fixture));
  }, FIXTURE_TIMEOUT_MS);

  it(
    'should have applied the scenario on the bare engine, so that equality is not vacuous',
    () => {
      expect(bare.pages).toBeGreaterThan(0);
      expect(bare.firstParagraphText.startsWith(TYPED)).toBe(true);
      expect(bare.boldAfterFormat).toBe(true);
      expect(bare.canUndoAfterEdit).toBe(true);
      expect(bare.textAfterUndo.includes(TYPED)).toBe(false);
    },
    TEST_TIMEOUT_MS
  );

  it.each(SCALAR_FIELDS)(
    'should give the component the same %s as the bare engine',
    (field) => {
      expect(viaComponent[field]).toEqual(bare[field]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'should save a document whose semantic digest has no difference from the bare engine save',
    () => {
      expect(diffSemanticDigests(bare.digest, viaComponent.digest)).toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'should save the same main document XML as the bare engine',
    () => {
      expect(viaComponent.mainDocumentXml).toBe(bare.mainDocumentXml);
    },
    TEST_TIMEOUT_MS
  );
});

describe('component on the real engine', () => {
  const small = FIXTURES.find((fixture) => fixture.name === 'yu-mincho-punctuation')!;
  let mounted: Awaited<ReturnType<typeof mountComponent>>;

  // Mounted for each test: the TestBed destroys every fixture after each test, and a destroyed
  // component holds the loading snapshot again.
  beforeEach(async () => {
    mounted = await mountComponent(readFixture(small));
    await settle(() => mounted.component.snapshot());
  }, FIXTURE_TIMEOUT_MS);

  it(
    'should resolve save() to a zip archive',
    async () => {
      const saved = await mounted.component.save();

      expect(Array.from(new Uint8Array(saved!).slice(0, 2))).toEqual([80, 75]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'should report the same page total through snapshot() and the state signal',
    () => {
      const total = mounted.component.snapshot().page.total;
      expect(total).toBeGreaterThan(0);
      expect(mounted.component.state().page.total).toBe(total);
    },
    TEST_TIMEOUT_MS
  );
});
