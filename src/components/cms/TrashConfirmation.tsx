import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TrashTarget } from '../../lib/trash-results';
import type { TrashReview } from '../../lib/trash-review';

type Request = {
  kind: TrashReview['kind'];
  targets: TrashTarget[];
  description: string;
  workspaceId?: string;
};
type Pending = {
  review: TrashReview;
  description: string;
  resolve: (review: TrashReview | null) => void;
  opener: Element | null;
  workspaceNames: Record<string, string>;
};

/** Async confirmation shared by sidebar, settings, library and trash actions. */
export function useTrashConfirmation(
  workspaces: { id: string; name: string }[]
) {
  const [pending, setPending] = useState<Pending>();
  const pendingRef = useRef<Pending | undefined>(undefined);
  const requesting = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      pendingRef.current?.resolve(null);
    };
  }, []);
  const finish = (accepted: boolean) => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = undefined;
    setPending(undefined);
    current.resolve(accepted ? current.review : null);
    requestAnimationFrame(() => {
      const original = current.opener;
      const path = current.review.groups[0]?.target.path;
      const fallback = path
        ? document.querySelector<HTMLElement>(
            `[data-page-path="${CSS.escape(path)}"] .cms-tree-page`
          )
        : null;
      const target =
        original instanceof HTMLElement &&
        original.isConnected &&
        original.matches(
          'button, a[href], input, textarea, select, [tabindex]'
        ) &&
        original.getClientRects().length > 0
          ? original
          : (fallback ??
            document.querySelector<HTMLElement>('.cms-sidebar button'));
      target?.focus();
    });
  };
  const confirm = async (request: Request): Promise<TrashReview | null> => {
    if (requesting.current) return null;
    requesting.current = true;
    const opener = document.activeElement;
    try {
      const response = await fetch('/api/workspace/trash/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          kind: request.kind,
          workspaceId: request.workspaceId,
          targets: request.targets.map((target) => ({
            id: target.id,
            path: target.path,
            revision: target.revision,
            title: target.title,
          })),
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(
          payload.error ?? '無法檢查受影響頁面，請重新整理後再試。'
        );
      if (!alive.current) return null;
      const review = payload.review as TrashReview;
      const count = new Set(
        review.groups.flatMap((group) => group.pages.map((page) => page.id))
      ).size;
      const below = count - review.groups.length;
      let description = request.description;
      if (request.kind === 'move' && !description.startsWith('重試')) {
        description =
          review.groups.length === 1
            ? `將「${review.groups[0].target.title}」${below ? `和底下 ${below} 個子頁面` : ''}移到垃圾桶？之後可從垃圾桶一起還原。`
            : `將 ${review.groups.length} 個頁面及 ${below} 個子頁面（共 ${count} 頁）移到垃圾桶？之後可從垃圾桶還原。`;
      } else if (description.startsWith('永久刪除垃圾桶中的'))
        description = `永久刪除垃圾桶中的 ${count} 個頁面？`;
      return await new Promise<TrashReview | null>((resolve) => {
        const next = {
          review,
          description,
          resolve,
          opener,
          workspaceNames: Object.fromEntries(
            workspaces.map((workspace) => [workspace.id, workspace.name])
          ),
        };
        pendingRef.current = next;
        setPending(next);
      });
    } finally {
      requesting.current = false;
    }
  };
  return {
    confirm,
    dialog: pending
      ? createPortal(
          <TrashConfirmation pending={pending} onFinish={finish} />,
          document.body
        )
      : null,
  };
}

function TrashConfirmation({
  pending,
  onFinish,
}: {
  pending: Pending;
  onFinish: (accepted: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const permanent = pending.review.kind === 'purge';
  const pages = [
    ...new Map(
      pending.review.groups
        .flatMap((group) => group.pages)
        .map((page) => [page.id, page])
    ).values(),
  ];
  const selected = pages.filter((page) => page.snapshot).length;
  useEffect(() => {
    dialog.current?.showModal();
    cancel.current?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="cms-trash-confirm"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
        if (event.key !== 'Tab') return;
        const controls = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), summary, [tabindex="0"]'
          ),
        ].filter((item) => item.getClientRects().length > 0);
        const first = controls[0],
          last = controls.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onFinish(false);
      }}
      onClose={() => onFinish(false)}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onFinish(true);
        }}
      >
        <header>
          <h2 id={titleId}>{permanent ? '確認永久刪除' : '確認移到垃圾桶'}</h2>
          <p id={descriptionId}>{pending.description}</p>
          <p>
            共 {pages.length} 頁，{selected}{' '}
            個選定公開快照將撤回。線上站點仍需部署。
          </p>
        </header>
        <section
          className="cms-trash-confirm-pages"
          tabIndex={0}
          aria-label="受影響頁面清單"
        >
          {pending.review.groups.map((group) => (
            <details
              key={group.target.id}
              open={pending.review.groups.length <= 2}
            >
              <summary>
                {group.target.title} · {group.pages.length} 頁
              </summary>
              {group.missing && (
                <p>檔案已不存在，這筆只會確認完成，不會重建文件。</p>
              )}
              <ul>
                {group.pages.map((page) => (
                  <li key={page.id}>
                    <strong>{page.title}</strong>
                    <span>
                      原位置：
                      {pending.workspaceNames[page.workspaceId] ??
                        page.workspaceId}{' '}
                      / {page.parentTitle || '工作區頂層'}
                    </span>
                    <small>{page.path}</small>
                    <span>
                      {page.snapshot
                        ? '選定公開快照將撤回'
                        : '沒有選定公開快照'}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
        <p className="cms-trash-confirm-note">
          {permanent
            ? 'MDX 檔案將永久刪除，無法從垃圾桶還原。未提交至 Git 的內容沒有 Git 備份。'
            : '之後可從垃圾桶還原整個回收群組。'}
          附件保留。
        </p>
        <footer>
          <button
            ref={cancel}
            type="button"
            data-trash-cancel
            onClick={() => onFinish(false)}
          >
            取消
          </button>
          <button type="submit" className="danger" data-trash-confirm>
            {permanent ? '確認永久刪除' : '確認移到垃圾桶'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
