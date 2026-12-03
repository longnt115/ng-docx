import { readViewSettings } from '@ronn/docx-engine/store';
import type { TreeDocxSessionView } from '@ronn/docx-engine/binding';

/** The document setting is shared by every field paint and memoized per package revision. */
export function createFormFieldShading(
  session: Pick<TreeDocxSessionView, 'packageRevision' | 'settingsRoot'>
): () => boolean {
  let revision = -1;
  let visible = true;
  return () => {
    const current = session.packageRevision();
    if (revision !== current) {
      revision = current;
      visible = !readViewSettings(session.settingsRoot()).doNotShadeFormData;
    }
    return visible;
  };
}
