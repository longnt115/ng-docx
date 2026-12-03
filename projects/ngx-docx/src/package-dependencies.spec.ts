// How this package asks for the engine, which decides whether an application ends up with one copy of it.
//
// The engine carries module-level state: the HarfBuzz shaper and its cache budget, the grapheme
// boundary strategy, and layout caches keyed by object identity. Two copies in one tree do not
// crash. They load the shaper twice and miss every identity-keyed cache, quietly. A regular
// dependency lets a package manager nest a second copy as soon as two ranges diverge, so the adapter
// declares the engine as a peer: the manager resolves one copy, and says so at install when it cannot.
//
// The same test exists upstream for the React adapter (packages/react/test/package-dependencies.test.ts).
// Moving the engine to a regular dependency is the failure both were written to catch.
//
// The decision is in ticket "Angular support window and peer ranges" and spec section 6.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

interface Manifest {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  devDependencies?: Record<string, string>;
}

// The Angular test builder runs from the workspace root.
const read = (path: string): Manifest =>
  JSON.parse(readFileSync(join(process.cwd(), path), 'utf8')) as Manifest;

const adapter = read('projects/ngx-docx/package.json');
const ENGINE = '@ronn/docx-engine';

describe('how @ronn/ngx-docx asks for the engine', () => {
  it('should declare the engine as a peer, so the application resolves one copy', () => {
    expect(adapter.peerDependencies?.[ENGINE]).toBeTypeOf('string');
    expect(adapter.dependencies?.[ENGINE]).toBeUndefined();
    expect(adapter.optionalDependencies?.[ENGINE]).toBeUndefined();
  });

  it('should require the engine peer instead of marking it optional', () => {
    // An optional peer is a suggestion: the manager installs nothing and stays silent. This package
    // cannot render a page without the engine, so there is no consumer for whom it is optional.
    expect(adapter.peerDependenciesMeta?.[ENGINE]?.optional).toBeUndefined();
  });

  it('should keep the engine installed for the workspace, so this package builds and tests against it', () => {
    // A peer is what a CONSUMER resolves. It does not install the engine for this package's own build.
    expect(adapter.devDependencies?.[ENGINE]).toBe('workspace:*');
  });

  it('should depend at run time on nothing but tslib', () => {
    // Everything else the adapter needs is a peer: Angular and the engine.
    expect(Object.keys(adapter.dependencies ?? {})).toEqual(['tslib']);
  });

  it('should declare the Angular majors it supports as peers', () => {
    expect(adapter.peerDependencies?.['@angular/core']).toBe('^21.0.0 || ^22.0.0');
    expect(adapter.peerDependencies?.['@angular/common']).toBe('^21.0.0 || ^22.0.0');
  });

  it('should not declare a typescript peer', () => {
    // Angular's own packages declare none; declarations built with 5.9 are read by 6.0 consumers.
    expect(adapter.peerDependencies?.['typescript']).toBeUndefined();
  });

  it('should not pull in the engine implementation dependencies', () => {
    for (const name of ['emf-converter', 'fflate', 'fast-xml-parser', 'harfbuzzjs']) {
      expect(adapter.dependencies?.[name]).toBeUndefined();
    }
  });

  it('should not depend on a Pro-licensed package', () => {
    const everything = {
      ...adapter.dependencies,
      ...adapter.peerDependencies,
      ...adapter.optionalDependencies,
    };
    const pro = Object.keys(everything).filter((name) =>
      /@docx-editor\.dev\/(pro|editor-api|docx-to-pdf|telemetry)/.test(name)
    );
    expect(pro).toEqual([]);
  });
});
