import { Editor, Node, Transforms } from 'slate';

/** Removes the typed "/query" (from the last "/" to the end of the block). */
export function deleteSlashQuery(slate: Editor) {
  const text = Node.string(slate);
  const slash = text.lastIndexOf('/');
  if (slash < 0) return;
  const end = Editor.end(slate, []);
  const start = Editor.before(slate, end, {
    distance: text.length - slash,
    unit: 'offset',
  });
  if (start) Transforms.delete(slate, { at: { anchor: start, focus: end } });
}

/** True when the block holds nothing but the typed "/query". */
export function onlySlashQuery(slate: Editor | undefined) {
  const text = slate ? Node.string(slate) : '';
  const slash = text.lastIndexOf('/');
  return !(slash >= 0 ? text.slice(0, slash) : text).trim();
}
