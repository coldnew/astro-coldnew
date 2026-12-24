import { ArrowRightLeft, Globe } from 'lucide-react';
import { isPrivateWorkspace } from '../../lib/workspace-features';

type Target = {
  id: string;
  name: string;
  publication?: 'blog' | null;
  features?: string[];
  private?: boolean;
};

/**
 * Moves the open page, with the pages under it, to another workspace in
 * one step: Blog gets its own button from any other workspace, the rest
 * a list. Moving never publishes; the page stays private. Notes in a
 * private workspace only move between private workspaces.
 */
export function MovePage({
  workspaces,
  current,
  disabled,
  onMove,
}: {
  workspaces: Target[];
  current: string;
  disabled: boolean;
  onMove: (target: string) => void;
}) {
  // A private (or 理財) workspace's notes only go to other private ones,
  // never towards Blog (the server refuses the rest).
  const fromPrivate = isPrivateWorkspace(
    workspaces.find((item) => item.id === current)
  );
  const blog = fromPrivate
    ? undefined
    : workspaces.find(
        (item) => item.publication === 'blog' && item.id !== current
      );
  const others = workspaces.filter(
    (item) =>
      item.id !== current &&
      item.id !== blog?.id &&
      (!fromPrivate || isPrivateWorkspace(item))
  );
  if (!blog && !others.length) return null;
  return (
    <section className="cms-move-page" aria-label="移動頁面">
      <div className="cms-move-page-actions">
        {blog && (
          <button
            type="button"
            className="cms-move-page-blog"
            disabled={disabled}
            onClick={() => onMove(blog.id)}
          >
            <Globe size={14} aria-hidden="true" /> 移到 {blog.name}
          </button>
        )}
        {others.length > 0 && (
          <label>
            <ArrowRightLeft size={14} aria-hidden="true" />
            <select
              aria-label="移動到工作區"
              value=""
              disabled={disabled}
              onChange={(event) => {
                if (event.target.value) onMove(event.target.value);
              }}
            >
              <option value="">
                {blog ? '移到其他工作區…' : '移到工作區…'}
              </option>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <small>
        子頁面、附件與連結會一起移動；頁面維持私人，公開請另外發布。
      </small>
    </section>
  );
}
