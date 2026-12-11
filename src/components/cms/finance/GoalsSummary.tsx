import { useEffect, useState } from 'react';
import { dayText, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { type Goal, goalStatus } from './goals';

/** The overview's short list of open savings goals, nearest date first. */
export function GoalsSummary({
  call,
  version,
  onShowGoals,
}: Pick<Shared, 'call' | 'version'> & { onShowGoals: () => void }) {
  const [goals, setGoals] = useState<Goal[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    call<{ goals: Goal[] }>('/goals')
      .then((data) => setGoals(data.goals))
      .catch(() => {});
  }, [call, version]);
  const today = dayText(new Date());
  const open = goals
    .filter((goal) => !goal.archived)
    .map((goal) => ({ goal, status: goalStatus(goal, today) }))
    .filter(({ status }) => !status.done);
  if (!open.length) return null;
  return (
    <section className="fin-goals-summary" aria-labelledby="fin-goals-title">
      <div className="fin-section-head">
        <h2 id="fin-goals-title">儲蓄目標</h2>
        <button type="button" onClick={onShowGoals}>
          看全部目標
        </button>
      </div>
      <ul className="fin-goal-list">
        {open.slice(0, 3).map(({ goal, status }) => (
          <li key={goal.id} className="fin-goal">
            <div className="fin-goal-main">
              <span>
                <strong>{goal.name}</strong>
                <small className={status.late ? 'fin-out' : ''}>
                  {status.late
                    ? `已過目標日 ${goal.targetDate}`
                    : status.monthly !== null
                      ? `每月需存 ${money(status.monthly, goal.currency)}（至 ${goal.targetDate}）`
                      : `還差 ${money(status.remaining, goal.currency)}`}
                </small>
              </span>
              <span>{status.percent}%</span>
            </div>
            <span
              className="fin-credit-track fin-goal-track"
              role="progressbar"
              aria-label={`${goal.name} 進度`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={status.percent}
            >
              <span style={{ width: `${status.percent}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
