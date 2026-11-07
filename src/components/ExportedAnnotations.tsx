export function ExportedAnnotations({
  entries = [],
}: {
  entries?: { id: string; text: string }[];
}) {
  if (!entries.length) return null;
  return (
    <section aria-label="作者批注" className="exported-annotations">
      <h2>作者批注</h2>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id}>
            <p style={{ whiteSpace: 'pre-wrap' }}>{entry.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
