import { useEffect, useRef, useState } from 'react';
import {
  listQueuedAttachments,
  type QueuedAttachmentSummary,
  queueAttachment,
  readQueuedAttachment,
  uploadQueuedAttachment,
  withAttachmentQueueLock,
} from './offline-attachment-store';
import type {
  OfflineAttachmentManifest,
  OfflineAttachmentRef,
} from './offline-attachments';

export function OfflineAttachmentPanel({
  page,
  workspaceId,
  draftKey,
  manifest,
  onAdd,
  onResult,
  onRemove,
  onBusy,
}: {
  page: string;
  workspaceId: string;
  draftKey: string;
  manifest: OfflineAttachmentManifest;
  onAdd: (item: OfflineAttachmentRef) => Promise<boolean>;
  onResult: (
    id: string,
    result: { url?: string; error?: string }
  ) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
  onBusy: (busy: boolean) => void;
}) {
  const [items, setItems] = useState<QueuedAttachmentSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  const busyRef = useRef(false);
  const manifestRef = useRef(manifest);
  manifestRef.current = manifest;
  const load = async () => {
    const entries = await listQueuedAttachments();
    if (active.current)
      setItems(
        entries.filter(
          (item) => item.page === page && item.workspaceId === workspaceId
        )
      );
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: immutable page identity for this panel.
  useEffect(() => {
    active.current = true;
    void load().catch(() => setMessage('無法讀取附件佇列，原紀錄未移除。'));
    return () => {
      active.current = false;
      controller.current?.abort();
    };
  }, []);
  const run = async (operation: (signal: AbortSignal) => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    onBusy(true);
    const abort = new AbortController();
    controller.current = abort;
    try {
      await operation(abort.signal);
    } catch (error) {
      if (active.current)
        setMessage(
          abort.signal.aborted
            ? '已停止上傳，正文與本機附件仍保留，可重試。'
            : error instanceof DOMException &&
                error.name === 'QuotaExceededError'
              ? '儲存空間不足，未加入新附件；正文與既有佇列仍保留。'
              : error instanceof Error
                ? error.message
                : '附件作業失敗，正文與檔案仍保留。'
        );
    } finally {
      busyRef.current = false;
      if (active.current) {
        setBusy(false);
        onBusy(false);
        void load().catch(() => {});
      }
    }
  };
  const add = (files: File[]) =>
    run(async (signal) => {
      for (const [index, file] of files.entries()) {
        signal.throwIfAborted();
        setMessage(`正在保存附件 ${index + 1}／${files.length}：${file.name}`);
        await withAttachmentQueueLock(async () => {
          const refs = manifestRef.current.items;
          if (
            refs.length >= 128 ||
            refs.reduce((sum, ref) => sum + ref.size, 0) + file.size >
              64 * 1024 * 1024
          )
            throw new Error(
              '此草稿附件超過 128 個或 64 MiB 上限，未加入此檔案。'
            );
          const queued = await listQueuedAttachments();
          if (
            queued.reduce((sum, item) => sum + item.size, 0) + file.size >
            256 * 1024 * 1024
          )
            throw new Error(
              '此裝置附件佇列超過 256 MiB，請先備份並清除不再使用的檔案。'
            );
          signal.throwIfAborted();
          const item = await queueAttachment(file, page, workspaceId, draftKey);
          if (!(await onAdd(item)))
            throw new Error(
              '檔案位元組已保留，但草稿參照尚未可靠保存；請保留視窗並重試保存草稿。'
            );
        });
      }
      setMessage('附件已保存至此裝置，尚未上傳。');
    });
  const upload = () =>
    run(async (signal) => {
      const refs = manifestRef.current.items.filter((item) => !item.url);
      const files = await listQueuedAttachments();
      for (const [index, ref] of refs.entries()) {
        signal.throwIfAborted();
        const item = files.find(
          (item) =>
            item.id === ref.id &&
            item.page === page &&
            item.workspaceId === workspaceId &&
            item.digest === ref.digest &&
            item.size === ref.size
        );
        if (!item)
          throw new Error(
            `「${ref.name}」的本機檔案不存在；請備份正文，移除待傳參照後重新選取原檔。`
          );
        setMessage(`正在上傳 ${index + 1}／${refs.length}：${ref.name}`);
        try {
          const full = await readQueuedAttachment(item.id);
          if (!full) throw new Error('本機附件已移除，正文仍保留。');
          const url = await uploadQueuedAttachment(full, signal);
          if (!(await onResult(ref.id, { url })))
            throw new Error(
              '附件已送達，但本機確認未保存；原檔仍保留，請重試同一檔案。'
            );
        } catch (error) {
          const message = signal.aborted
            ? '上傳已停止，可重試同一檔案。'
            : error instanceof Error
              ? error.message
              : '上傳失敗';
          await onResult(ref.id, { error: message });
          throw error;
        }
      }
      setMessage('所選附件已全部確認上傳；正文仍需核對後同步。');
    });
  return (
    <section aria-label="離線附件佇列">
      <h3>附件佇列</h3>
      <p>
        先保存至此裝置，再由你選擇上傳。上傳附件不會儲存或發布正文；成功與失敗項目分開保留。每檔最多
        20 MiB。
      </p>
      <input
        ref={input}
        type="file"
        multiple
        aria-label="選擇離線附件"
        disabled={busy}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void add(files);
        }}
      />
      <div className="offline-actions">
        <button
          type="button"
          disabled={busy || !manifest.items.some((item) => !item.url)}
          onClick={() => void upload()}
        >
          連線後上傳待傳附件
        </button>
        {busy && (
          <button type="button" onClick={() => controller.current?.abort()}>
            停止附件作業
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void load().catch(() => setMessage('無法重新讀取附件佇列。'))
          }
        >
          重新讀取附件佇列
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <ul>
        {manifest.items.map((ref) => (
          <li key={ref.id}>
            {ref.name} · {(ref.size / 1024 / 1024).toFixed(2)} MiB ·{' '}
            {ref.url
              ? '已確認上傳'
              : ref.error
                ? '上傳未完成'
                : '僅此裝置／待傳'}
            {ref.error && <p>{ref.error}</p>}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRemove(ref.id)}
            >
              移除此草稿的附件參照：{ref.name}
            </button>
            <button
              type="button"
              onClick={() => {
                const item = items.find((item) => item.id === ref.id);
                if (!item) {
                  setMessage('本機檔案不存在，請保留正文與完整草稿備份。');
                  return;
                }
                void downloadAttachment(item).catch(() =>
                  setMessage('無法讀取本機附件，請保留正文並重試。')
                );
              }}
            >
              下載附件備份：{ref.name}
            </button>
          </li>
        ))}
      </ul>
      {items
        .filter((item) => !manifest.items.some((ref) => ref.id === item.id))
        .map((item) => (
          <p key={item.id}>
            獨立保留：{item.name}{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await withAttachmentQueueLock(async () => {
                    const live = (await listQueuedAttachments()).find(
                      (current) =>
                        current.id === item.id && current.digest === item.digest
                    );
                    if (!live)
                      throw new Error('附件已由其他視窗清除，請重新選取原檔。');
                    if (!(await onAdd(live)))
                      throw new Error('附件參照未能保存，原檔仍保留。');
                  });
                })
              }
            >
              加入此草稿：{item.name}
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadAttachment(item).catch(() =>
                  setMessage('無法讀取本機附件，請保留正文並重試。')
                )
              }
            >
              下載獨立附件備份：{item.name}
            </button>
          </p>
        ))}
    </section>
  );
}
export async function downloadAttachment(summary: QueuedAttachmentSummary) {
  const item = await readQueuedAttachment(summary.id);
  if (!item || !(item.bytes instanceof ArrayBuffer))
    throw new Error('本機附件不存在或格式不相容，未移除正文或草稿。');
  const url = URL.createObjectURL(new Blob([item.bytes], { type: item.type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = item.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
