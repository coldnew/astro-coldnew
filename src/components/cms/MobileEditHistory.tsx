import type { YooEditor } from '@yoopta/editor';
import { Redo2, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Make local edit history reachable without a hardware keyboard. */
export function MobileEditHistory({
  editor,
  disabled,
}: {
  editor: YooEditor;
  disabled: boolean;
}) {
  const [available, setAvailable] = useState({ undo: false, redo: false });
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setAvailable({
          undo: editor.historyStack.undos.length > 0,
          redo: editor.historyStack.redos.length > 0,
        })
      );
    };
    editor.on('change', update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      editor.off('change', update);
    };
  }, [editor]);
  return (
    <div className="cms-mobile-edit-history" role="group" aria-label="編輯歷史">
      {(['undo', 'redo'] as const).map((action) => (
        <button
          key={action}
          type="button"
          disabled={disabled || !available[action]}
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor[action]()}
        >
          {action === 'undo' ? (
            <Undo2 size={18} aria-hidden="true" />
          ) : (
            <Redo2 size={18} aria-hidden="true" />
          )}
          {action === 'undo' ? '撤銷' : '重做'}
        </button>
      ))}
    </div>
  );
}
