// Helpers for the "component against bare engine" behavior test.
//
// `runOnBareEngine` and `runOnComponent` differ only in who creates the engine instance. Both hand
// that instance to the shared `runScenario`, so a difference in the result is a difference the
// adapter introduced.

import { ChangeDetectionStrategy, Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { DocumentSource } from '@ronn/docx-engine/contracts/editor';
import { createDocxEditor } from '@ronn/docx-engine/editor';
import { NgDocxEditorComponent } from '../lib/ng-docx-editor';
import { runScenario, type ScenarioResult } from './behavior-support';

/** How long to wait for the component to create its engine after the first render. */
const ENGINE_CREATION_TIMEOUT_MS = 10000;
const POLL_INTERVAL_MS = 50;

const sleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Run the scenario on an instance made by `createDocxEditor` and attached to a plain `div`. */
export async function runOnBareEngine(document: DocumentSource): Promise<ScenarioResult> {
  const editor = createDocxEditor({ document });
  const host = globalThis.document.createElement('div');
  globalThis.document.body.appendChild(host);
  editor.attach(host);
  try {
    return await runScenario(editor);
  } finally {
    editor.detach();
    editor.destroy();
    host.remove();
  }
}

@Component({
  selector: 'ng-docx-behavior-host',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-docx-editor #editor [document]="document" />`,
})
class BehaviorHost {
  document: DocumentSource = 'blank';
}

/** A mounted component, and the means to remove it. */
export interface MountedComponent {
  readonly component: NgDocxEditorComponent;
  readonly fixture: ComponentFixture<BehaviorHost>;
}

/**
 * Mount `NgDocxEditorComponent` in a zoneless TestBed and wait until it has created its engine.
 * The wait polls `getEditor()`, because the component creates the engine after its first render.
 */
export async function mountComponent(document: DocumentSource): Promise<MountedComponent> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(BehaviorHost);
  fixture.componentInstance.document = document;
  fixture.autoDetectChanges(true);
  const component = fixture.debugElement.children[0]!.componentInstance as NgDocxEditorComponent;

  const started = Date.now();
  while (component.getEditor() === null) {
    if (Date.now() - started > ENGINE_CREATION_TIMEOUT_MS) {
      fixture.destroy();
      throw new Error(`the component created no engine within ${ENGINE_CREATION_TIMEOUT_MS} ms`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
  return { component, fixture };
}

/** Run the scenario on the instance a mounted `NgDocxEditorComponent` holds. */
export async function runOnComponent(document: DocumentSource): Promise<ScenarioResult> {
  const { component, fixture } = await mountComponent(document);
  try {
    return await runScenario(component.getEditor()!);
  } finally {
    fixture.destroy();
  }
}
