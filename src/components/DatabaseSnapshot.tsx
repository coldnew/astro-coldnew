/**
 * `<DatabaseView data="…" />` outside the notes app: a static table made
 * when the page was published (rows that are public) or previewed.
 */
type Snapshot = {
  missing?: boolean;
  title?: string;
  view?: string;
  columns?: string[];
  rows?: { title: string; url?: string; cells: string[] }[];
};

export function DatabaseSnapshot({ data }: { data?: string }) {
  let snapshot: Snapshot | null = null;
  try {
    snapshot = data ? JSON.parse(data) : null;
  } catch {
    snapshot = null;
  }
  if (!snapshot || snapshot.missing)
    return <p className="note-database-note">（這個資料庫檢視沒有公開內容）</p>;
  const [titleColumn, ...columns] = snapshot.columns ?? [];
  return (
    <figure className="note-database not-prose">
      <figcaption>
        {snapshot.title}
        {snapshot.view && <small> · {snapshot.view}</small>}
      </figcaption>
      {snapshot.rows?.length ? (
        <div className="note-database-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{titleColumn}</th>
                {columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {snapshot.rows.map((row, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a snapshot never reorders
                <tr key={index}>
                  <th scope="row">
                    {row.url ? <a href={row.url}>{row.title}</a> : row.title}
                  </th>
                  {row.cells.map((cell, column) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: columns are fixed
                    <td key={column}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="note-database-note">目前沒有公開的資料列。</p>
      )}
    </figure>
  );
}
