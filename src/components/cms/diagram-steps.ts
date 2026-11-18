/**
 * Progress of an AI diagram (AI13): 讀取 repo → 撰寫圖表 → 驗證（第 n 次修正）
 * → 完成, from the server's `step` events.
 */
export type DiagramResult = {
  id: string;
  title: string;
  type: string;
  repo: string;
  commit: string;
  date: string;
  evidence?: boolean;
  attempts?: number;
};

export type DiagramStepEvent = {
  step?: unknown;
  attempt?: unknown;
  [key: string]: unknown;
};

export type DiagramProgress = {
  /** 0 讀取 repo, 1 撰寫圖表, 2 驗證, 3 完成; -1 before any step. */
  at: number;
  attempt: number;
  /** The last validation failed and the AI is repairing it. */
  repairing: boolean;
};

export const NO_PROGRESS: DiagramProgress = {
  at: -1,
  attempt: 1,
  repairing: false,
};

const ORDER: Record<string, number> = {
  repo: 0,
  compose: 1,
  validate: 2,
  invalid: 2,
  done: 3,
};

export function diagramProgress(
  current: DiagramProgress,
  event: DiagramStepEvent
): DiagramProgress {
  const at = ORDER[String(event.step)];
  if (at === undefined) return current;
  const attempt = Math.max(1, Math.floor(Number(event.attempt) || 1));
  if (event.step === 'invalid') return { at, attempt, repairing: true };
  return {
    at,
    attempt: event.step === 'repo' ? current.attempt : attempt,
    repairing:
      event.step === 'compose'
        ? attempt > 1
        : event.step === 'validate'
          ? false
          : current.repairing,
  };
}

/** The four steps with their labels for this progress. */
export function diagramSteps(progress: DiagramProgress) {
  const repair = progress.attempt - 1;
  return [
    '讀取 repo',
    repair > 0 ? `修正圖表（第 ${repair} 次）` : '撰寫圖表',
    repair > 0 ? `驗證（第 ${repair} 次修正）` : '驗證',
    '完成',
  ].map((label, index) => ({
    label,
    state:
      index < progress.at || progress.at === 3
        ? ('done' as const)
        : index === progress.at
          ? ('active' as const)
          : ('pending' as const),
  }));
}

/** One line for the chat panel's status. */
export function diagramStatus(progress: DiagramProgress) {
  const steps = diagramSteps(progress);
  const active = steps.find((step) => step.state === 'active');
  if (progress.at === 3) return '圖表完成';
  if (!active) return '';
  return progress.repairing && progress.at === 2
    ? '驗證未通過，修正中…'
    : `${active.label}…`;
}

export const diagramPreviewUrl = (id: string) =>
  `/api/workspace/ai/diagram?id=${encodeURIComponent(id)}`;

/** A diagram from a server event, or null. */
export function readDiagram(value: unknown): DiagramResult | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string') return null;
  const text = (key: string) =>
    typeof item[key] === 'string' ? (item[key] as string) : '';
  return {
    id: item.id,
    title: text('title'),
    type: text('type'),
    repo: text('repo'),
    commit: text('commit'),
    date: text('date'),
    evidence: item.evidence === true,
    attempts: Number(item.attempts) || 1,
  };
}
