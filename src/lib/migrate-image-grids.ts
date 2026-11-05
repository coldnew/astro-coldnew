import { readImageGallery } from '../components/cms/image-model';
import { parseKnowledge } from './knowledge-syntax';

/** Only recognized static image groups change; code comparisons stay untouched. */
export function migrateImageGrids(markdown: string) {
  const changes: { start: number; end: number; value: string }[] = [];
  const walk = (node: any) => {
    if (node.type === 'mdxJsxFlowElement' && node.name === 'div') {
      const start = node.position.start.offset,
        end = node.position.end.offset;
      const source = markdown.slice(start, end);
      const group = readImageGallery(node, source, true);
      if (group) {
        const eol = source.includes('\r\n') ? '\r\n' : '\n';
        const quote = (text: string) =>
          text
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/\r/g, '&#13;')
            .replace(/\n/g, '&#10;');
        const cells = group.cells.map((cell) =>
          [
            `  <ImageGridItem${cell.label ? ` title="${quote(cell.label)}"` : ''}>`,
            cell.images
              .map((image) => {
                const slot = group.slots[image.gallerySlot];
                return source.slice(slot.start, slot.end);
              })
              .join(eol + eol),
            '  </ImageGridItem>',
          ].join(eol + eol)
        );
        changes.push({
          start,
          end,
          value: [
            `<ImageGrid columns="${group.columns}">`,
            ...cells,
            '</ImageGrid>',
          ].join(eol + eol),
        });
        return;
      }
    }
    for (const child of node.children || []) walk(child);
  };
  walk(parseKnowledge(markdown));
  let output = markdown;
  for (const change of changes.sort((a, b) => b.start - a.start))
    output =
      output.slice(0, change.start) + change.value + output.slice(change.end);
  return { markdown: output, count: changes.length };
}
