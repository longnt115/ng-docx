// Lists what a DOCX contains: its parts, and counts of the elements that matter for choosing test fixtures.
// Reads the file with fflate (a dependency of the engine). Never extracts to disk, never runs anything.
//
// Usage: node tools/inspect-docx.mjs <file.docx> [...]

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename } from 'node:path';

const require = createRequire(new URL('../packages/engine/package.json', import.meta.url));
const { unzipSync, strFromU8 } = require('fflate');

const COUNTS = {
  paragraphs: /<w:p[ >]/g,
  tables: /<w:tbl>/g,
  listItems: /<w:numPr>/g,
  images: /<w:drawing>|<w:pict>/g,
  fields: /<w:fldChar|<w:fldSimple/g,
  contentControls: /<w:sdt>/g,
  hyperlinks: /<w:hyperlink[ >]/g,
  rtl: /<w:bidi[ \/>]|<w:rtl[ \/>]/g,
  trackedChanges: /<w:ins |<w:del /g,
  footnotes: /<w:footnoteReference/g,
  sections: /<w:sectPr/g,
};

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file);
  let entries;
  try {
    entries = unzipSync(new Uint8Array(bytes));
  } catch (error) {
    console.log(JSON.stringify({ file: basename(file), error: String(error).slice(0, 80) }));
    continue;
  }
  const names = Object.keys(entries);
  const body = entries['word/document.xml'] ? strFromU8(entries['word/document.xml']) : '';
  const counts = Object.fromEntries(
    Object.entries(COUNTS).map(([name, pattern]) => [name, (body.match(pattern) ?? []).length])
  );
  const headerFooter = names.filter((name) => /^word\/(header|footer)\d*\.xml$/.test(name)).length;
  console.log(
    JSON.stringify({
      file: basename(file),
      bytes: bytes.length,
      parts: names.length,
      headerFooterParts: headerFooter,
      media: names.filter((name) => name.startsWith('word/media/')).length,
      ...counts,
    })
  );
}
