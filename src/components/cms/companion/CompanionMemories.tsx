import { X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { errorText, fetchJson } from '../request-utils';

/**
 * What a companion remembers (`memory.md`): forget a line or add one.
 * Each change writes the whole list back.
 */
export function CompanionMemories({
  companionId,
  memories,
  onChange,
}: {
  companionId: string;
  memories: string[];
  onChange: (memories: string[]) => void;
}) {
  const [added, setAdded] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const write = async (next: string[]) => {
    setBusy(true);
    setError('');
    try {
      const data = await fetchJson<{ memories: string[] }>(
        '/api/companion/memory',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: companionId, memories: next }),
        }
      );
      onChange(data.memories);
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    const fact = added.trim();
    if (fact && (await write([...memories, fact]))) setAdded('');
  };
  return (
    <details className="companion-memories">
      <summary>記得的事（{memories.length}）</summary>
      {error && (
        <p className="companion-error" role="alert">
          {error}
        </p>
      )}
      <ul>
        {memories.map((fact, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same fact can appear twice.
          <li key={`${index}-${fact}`}>
            <span>{fact}</span>
            <button
              type="button"
              className="companion-icon-button"
              aria-label={`忘記：${fact}`}
              disabled={busy}
              onClick={() =>
                void write(memories.filter((_, other) => other !== index))
              }
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      <form className="companion-memory-add" onSubmit={add}>
        <input
          aria-label="新增記得的事"
          placeholder="想讓伴侶記住的事…"
          value={added}
          maxLength={300}
          onChange={(event) => setAdded(event.target.value)}
        />
        <button
          type="submit"
          className="companion-text-button"
          disabled={busy || !added.trim()}
        >
          加入
        </button>
      </form>
    </details>
  );
}
