export type DocumentTool = 'outline' | 'annotations';
export function DocumentTools({
  active,
  onSelect,
}: {
  active: DocumentTool;
  onSelect: (tool: DocumentTool) => void;
}) {
  return (
    <nav className="cms-document-tools" aria-label="文件輔助工具">
      {(
        [
          ['outline', '目錄'],
          ['annotations', '批注'],
        ] as const
      ).map(([tool, label]) => (
        <button
          type="button"
          key={tool}
          aria-pressed={active === tool}
          onClick={() => onSelect(tool)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
