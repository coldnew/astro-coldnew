import type { YooEditor } from '@yoopta/editor';
import { useEffect } from 'react';
import { installCrossSelection } from './cross-selection';

/** Lets a text selection run across paragraphs (see `cross-selection.ts`). */
export function CrossBlockSelection({
  editor,
  enabled,
  version,
}: {
  editor: YooEditor;
  enabled: boolean;
  /** Changes when the editor document (and so its root) is replaced. */
  version: number;
}) {
  useEffect(() => {
    void version;
    if (!enabled) return;
    let installed: ReturnType<typeof installCrossSelection> | undefined;
    // The editor root renders after the first commit.
    const frame = requestAnimationFrame(() => {
      installed = installCrossSelection(editor);
    });
    return () => {
      cancelAnimationFrame(frame);
      installed?.dispose();
    };
  }, [editor, enabled, version]);
  return null;
}
