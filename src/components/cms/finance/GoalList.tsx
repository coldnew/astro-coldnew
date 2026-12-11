import { money } from '../finance-app-model';
import { type Goal, goalStatus } from './goals';

/**
 * Open savings goals, nearest date first, each with progress and what it
 * needs per month (or a missed date). Finished and archived goals are left
 * out.
 */
export function GoalList({
  goals,
  today,
  limit,
}: {
  goals: Goal[];
  today: string;
  limit?: number;
}) {
  const open = goals
    .filter((goal) => !goal.archived)
    .map((goal) => ({ goal, status: goalStatus(goal, today) }))
    .filter(({ status }) => !status.done)
    .slice(0, limit);
  if (!open.length) return null;
  return (
    <ul className="fin-goal-list fin-goal-summary">
      {open.map(({ goal, status }) => (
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
  );
}

/** True when `GoalList` would show something. */
export const hasOpenGoals = (goals: Goal[], today: string) =>
  goals.some((goal) => !goal.archived && !goalStatus(goal, today).done);
