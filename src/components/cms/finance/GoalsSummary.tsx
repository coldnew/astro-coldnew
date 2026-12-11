import { useEffect, useState } from 'react';
import { dayText } from '../finance-app-model';
import type { Shared } from './finance-types';
import { GoalList, hasOpenGoals } from './GoalList';
import type { Goal } from './goals';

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
  if (!hasOpenGoals(goals, today)) return null;
  return (
    <section className="fin-goals-summary" aria-labelledby="fin-goals-title">
      <div className="fin-section-head">
        <h2 id="fin-goals-title">儲蓄目標</h2>
        <button type="button" onClick={onShowGoals}>
          看全部目標
        </button>
      </div>
      <GoalList goals={goals} today={today} limit={3} />
    </section>
  );
}
