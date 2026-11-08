import type {
  EmptyTrashResult,
  TrashMoveItem,
  TrashTarget,
} from '../../lib/trash-results';

export function PurgeResults({
  report,
  busy,
  onRetry,
}: {
  report: EmptyTrashResult;
  busy: boolean;
  onRetry: (targets: TrashTarget[]) => void;
}) {
  const pending = report.results
    .filter((item) => !item.ok)
    .flatMap((item) => item.retryTargets);
  return (
    <section className="cms-trash-results" aria-label="永久刪除逐項結果">
      <h2>永久刪除結果</h2>
      <p>
        累計刪除 {report.purged} 個頁面；
        {report.results.filter((item) => !item.ok).length}{' '}
        個群組未完成。附件保留。
      </p>
      <p>這是本機檔案與選定快照的結果；線上站點仍需部署。</p>
      {pending.length > 0 && (
        <button type="button" disabled={busy} onClick={() => onRetry(pending)}>
          重試未完成項目
        </button>
      )}
      <ul>
        {report.results.map((item) => (
          <li key={item.id} data-result={item.ok ? 'success' : 'failed'}>
            <strong>{item.title || item.path}</strong>
            <span>{item.ok ? '已完成' : '未完成'}</span>
            <p>{item.message}</p>
            {item.publicationWithdrawal && (
              <p>
                {item.publicationWithdrawal.ok
                  ? '選定公開快照已檢查／撤回。'
                  : '公開快照撤回未完成，檔案保留。'}
              </p>
            )}
            {!item.ok && item.retryTargets.length > 0 && (
              <button
                type="button"
                aria-label={`重試 ${item.title || item.path}`}
                disabled={busy}
                onClick={() => onRetry(item.retryTargets)}
              >
                重試此項
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MoveResults({
  items,
  busy,
  onRetry,
}: {
  items: TrashMoveItem[];
  busy: boolean;
  onRetry: (items: TrashMoveItem[]) => void;
}) {
  const pending = items.filter((item) => !item.ok);
  return (
    <section className="cms-trash-results" aria-label="移入垃圾桶逐項結果">
      <p>本機回收與公開快照撤回分開記錄；線上站點仍需部署。</p>
      {pending.length > 0 && (
        <button type="button" disabled={busy} onClick={() => onRetry(pending)}>
          重試未完成項目
        </button>
      )}
      <ul>
        {items.map((item) => (
          <li key={item.id} data-result={item.ok ? 'success' : 'failed'}>
            <strong>{item.title || item.path}</strong>
            <p>
              本機：
              {item.localComplete
                ? '已移到垃圾桶'
                : item.localIds.length
                  ? `部分完成（${item.localIds.length} 頁）`
                  : '尚未確認完成'}
            </p>
            <p>
              公開快照：
              {!item.publicationWithdrawal
                ? '尚未確認'
                : !item.publicationWithdrawal.ok
                  ? '撤回未完成'
                  : item.publicationWithdrawal.withdrawn.length
                    ? '已撤回選定版本'
                    : '沒有待撤回的選定版本'}
            </p>
            {!item.ok && (
              <>
                <p>{item.message}</p>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`重試 ${item.title || item.path}`}
                  onClick={() => onRetry([item])}
                >
                  重試此項
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
