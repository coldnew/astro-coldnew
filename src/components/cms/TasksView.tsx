import { CalendarDays, FileText, ListTodo } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { dayString, formatDay } from '../../lib/date-mention';

export type IndexedTask = {
  pageId: string;
  title: string;
  path: string;
  revision: string;
  workspaceId: string;
  line: number;
  text: string;
  checked: boolean;
  due: string;
};

type Group = { key: string; label: string; tasks: IndexedTask[] };

/** Overdue, today, upcoming, then undated tasks grouped by page. */
export function groupTasks(tasks: IndexedTask[], today: string): Group[] {
  const open = tasks.filter((task) => !task.checked);
  const groups: Group[] = [
    {
      key: 'overdue',
      label: '逾期',
      tasks: open.filter((t) => t.due && t.due < today),
    },
    { key: 'today', label: '今天', tasks: open.filter((t) => t.due === today) },
    {
      key: 'upcoming',
      label: '接下來',
      tasks: open.filter((t) => t.due > today),
    },
  ];
  const undated = new Map<string, IndexedTask[]>();
  for (const task of open.filter((t) => !t.due))
    undated.set(task.pageId, [...(undated.get(task.pageId) ?? []), task]);
  for (const [pageId, list] of undated)
    groups.push({
      key: `page-${pageId}`,
      label: list[0].title || '未命名筆記',
      tasks: list,
    });
  const done = tasks.filter((task) => task.checked);
  if (done.length) groups.push({ key: 'done', label: '已完成', tasks: done });
  return groups.filter((group) => group.tasks.length);
}

/** Every GFM task across the notes; checking one edits only its line. */
export function TasksView({
  workspaceId,
  workspaceName,
  version,
  onOpen,
}: {
  workspaceId: string;
  workspaceName: string;
  /** Changes when pages change, so the list follows edits. */
  version: unknown;
  onOpen: (task: IndexedTask) => void;
}) {
  const [tasks, setTasks] = useState<IndexedTask[] | null>(null);
  const [scope, setScope] = useState<'all' | 'workspace'>('all');
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (scope === 'workspace') params.set('workspace', workspaceId);
    if (showDone) params.set('done', '1');
    const response = await fetch(`/api/workspace/index/tasks?${params}`, {
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? '無法讀取待辦');
    setTasks(data.tasks);
  }, [scope, showDone, workspaceId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version means pages changed
  useEffect(() => {
    load().catch((reason) => setError(reason.message));
  }, [load, version]);

  const toggle = async (task: IndexedTask) => {
    const key = `${task.pageId}:${task.line}`;
    setBusy(key);
    setError('');
    // Show the new state at once; a failed save reloads the truth.
    setTasks((current) =>
      (current ?? []).map((item) =>
        item.pageId === task.pageId && item.line === task.line
          ? { ...item, checked: !task.checked }
          : item
      )
    );
    try {
      const response = await fetch('/api/workspace/index/task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: task.path,
          revision: task.revision,
          line: task.line,
          text: task.text,
          checked: !task.checked,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? '無法更新待辦');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      await load().catch(() => {});
    } finally {
      setBusy('');
    }
  };

  const today = dayString(new Date());
  const groups = tasks ? groupTasks(tasks, today) : [];
  return (
    <section className="cms-tasks" aria-label="待辦">
      <header className="cms-tasks-header">
        <h1>
          <ListTodo size={26} aria-hidden="true" /> 待辦
        </h1>
        <p>所有筆記中的 `- [ ]` 項目；在待辦後加上 @日期 即為到期日。</p>
        <div className="cms-tasks-tools">
          <select
            aria-label="範圍"
            value={scope}
            onChange={(event) =>
              setScope(event.target.value as 'all' | 'workspace')
            }
          >
            <option value="all">全部工作區</option>
            <option value="workspace">只看「{workspaceName}」</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={showDone}
              onChange={(event) => setShowDone(event.target.checked)}
            />
            顯示已完成
          </label>
        </div>
      </header>
      {error && (
        <p className="cms-error" role="alert">
          {error}
        </p>
      )}
      {tasks && !groups.length && (
        <p className="cms-tasks-empty">沒有待辦事項。</p>
      )}
      {groups.map((group) => (
        <section
          key={group.key}
          className={`cms-tasks-group ${group.key}`}
          aria-label={group.label}
        >
          <h2>
            {group.key.startsWith('page-') ? (
              <FileText size={14} aria-hidden="true" />
            ) : (
              <CalendarDays size={14} aria-hidden="true" />
            )}
            {group.label}
            <small>{group.tasks.length}</small>
          </h2>
          <ul>
            {group.tasks.map((task) => (
              <li key={`${task.pageId}:${task.line}`}>
                <input
                  type="checkbox"
                  aria-label={`${task.checked ? '取消完成' : '完成'}：${task.text}`}
                  checked={task.checked}
                  disabled={busy === `${task.pageId}:${task.line}`}
                  onChange={() => void toggle(task)}
                />
                <span className={task.checked ? 'done' : ''}>
                  {task.text || '（空白待辦）'}
                </span>
                {task.due && (
                  <time
                    dateTime={task.due}
                    className={task.due < today && !task.checked ? 'late' : ''}
                  >
                    {formatDay(task.due)}
                  </time>
                )}
                {!group.key.startsWith('page-') && (
                  <button type="button" onClick={() => onOpen(task)}>
                    {task.title || '未命名筆記'}
                  </button>
                )}
                {group.key.startsWith('page-') && (
                  <button type="button" onClick={() => onOpen(task)}>
                    開啟
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
