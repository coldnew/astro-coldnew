export type DocumentTool = 'outline' | 'annotations' | 'ai';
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
          ['ai', 'AI 寫作'],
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
