import { Brain, CheckCircle2, Clock, Flame } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  calculateLeetCodeStats,
  type LeetCodeStats as LeetCodeStatsType,
} from '../lib/leetcode-spaced-repetition';

export type LeetCodeStatsProps = {
  database?: string;
  stats?: LeetCodeStatsType;
};

export function LeetCodeStats({
  database,
  stats: staticStats,
}: LeetCodeStatsProps) {
  const [stats, setStats] = useState<LeetCodeStatsType>(
    staticStats || {
      total: 0,
      byDifficulty: { Easy: 0, Medium: 0, Hard: 0 },
      byStatus: { 未開始: 0, 練習中: 0, 已掌握: 0, 需重刷: 0 },
      dueCount: 0,
      masteredPercentage: 0,
    }
  );
  const [loading, setLoading] = useState(Boolean(database && !staticStats));

  const load = useCallback(async () => {
    if (!database) return;
    try {
      const response = await fetch(
        `/api/workspace/database?id=${encodeURIComponent(database)}`,
        { cache: 'no-store' }
      );
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data.rows)) {
        setStats(calculateLeetCodeStats(data.rows));
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [database]);

  useEffect(() => {
    if (database && !staticStats) {
      void load();
    }
  }, [database, staticStats, load]);

  return (
    <section className="cms-lc-stats" aria-label="LeetCode 刷題統計與進度">
      <div className="cms-lc-stats-grid">
        {/* Total card */}
        <div className="cms-lc-stat-card">
          <div className="cms-lc-stat-icon total">
            <Brain size={18} aria-hidden="true" />
          </div>
          <div className="cms-lc-stat-info">
            <span className="cms-lc-stat-label">題庫總數</span>
            <span className="cms-lc-stat-value">
              {loading ? '…' : stats.total}
            </span>
          </div>
        </div>

        {/* Due today card */}
        <div
          className={`cms-lc-stat-card ${stats.dueCount > 0 ? 'highlight-due' : ''}`}
        >
          <div className="cms-lc-stat-icon due">
            <Clock size={18} aria-hidden="true" />
          </div>
          <div className="cms-lc-stat-info">
            <span className="cms-lc-stat-label">今日待複習</span>
            <span className="cms-lc-stat-value due">
              {loading ? '…' : stats.dueCount}
            </span>
          </div>
        </div>

        {/* Mastered percentage */}
        <div className="cms-lc-stat-card">
          <div className="cms-lc-stat-icon mastered">
            <CheckCircle2 size={18} aria-hidden="true" />
          </div>
          <div className="cms-lc-stat-info">
            <span className="cms-lc-stat-label">掌握率</span>
            <span className="cms-lc-stat-value">
              {loading ? '…' : `${stats.masteredPercentage}%`}
            </span>
          </div>
        </div>

        {/* Active practice count */}
        <div className="cms-lc-stat-card">
          <div className="cms-lc-stat-icon practicing">
            <Flame size={18} aria-hidden="true" />
          </div>
          <div className="cms-lc-stat-info">
            <span className="cms-lc-stat-label">進行中 / 需重刷</span>
            <span className="cms-lc-stat-value">
              {loading ? '…' : stats.byStatus.練習中 + stats.byStatus.需重刷}
            </span>
          </div>
        </div>
      </div>

      {/* Difficulty Breakdown pills */}
      <div className="cms-lc-breakdown-row">
        <div className="cms-lc-diff-pills">
          <span className="cms-lc-diff-pill easy">
            Easy: <strong>{stats.byDifficulty.Easy}</strong>
          </span>
          <span className="cms-lc-diff-pill medium">
            Medium: <strong>{stats.byDifficulty.Medium}</strong>
          </span>
          <span className="cms-lc-diff-pill hard">
            Hard: <strong>{stats.byDifficulty.Hard}</strong>
          </span>
        </div>

        <div className="cms-lc-status-pills">
          <span className="cms-lc-status-pill">
            未開始: {stats.byStatus.未開始}
          </span>
          <span className="cms-lc-status-pill">
            練習中: {stats.byStatus.練習中}
          </span>
          <span className="cms-lc-status-pill">
            已掌握: {stats.byStatus.已掌握}
          </span>
          {stats.byStatus.需重刷 > 0 && (
            <span className="cms-lc-status-pill replay">
              需重刷: {stats.byStatus.需重刷}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
