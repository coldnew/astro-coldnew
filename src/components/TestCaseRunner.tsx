import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useId, useState } from 'react';
import { compareOutputs, type TestCase } from '../lib/leetcode-testcases';

export type TestCaseProp = {
  id?: string;
  name?: string;
  input: string;
  expected: string;
  actual?: string;
};

export type TestCaseRunnerProps = {
  cases?: TestCaseProp[];
  data?: string;
  title?: string;
};

export function TestCaseRunner({
  cases: initialCases,
  data,
  title = '測試案例驗證',
}: TestCaseRunnerProps) {
  const componentId = useId();

  // Parse cases from props or data string
  const parsedFromData = (): TestCase[] => {
    if (data) {
      try {
        const raw = JSON.parse(data);
        if (Array.isArray(raw)) {
          return raw.map((item, idx) => ({
            id: item.id || `case-${idx + 1}`,
            name: item.name || `範例 ${idx + 1}`,
            input: String(item.input ?? ''),
            expected: String(item.expected ?? ''),
            actual: item.actual ? String(item.actual) : '',
          }));
        }
      } catch {
        // invalid JSON
      }
    }
    if (Array.isArray(initialCases)) {
      return initialCases.map((item, idx) => ({
        id: item.id || `case-${idx + 1}`,
        name: item.name || `範例 ${idx + 1}`,
        input: String(item.input ?? ''),
        expected: String(item.expected ?? ''),
        actual: item.actual ? String(item.actual) : '',
      }));
    }
    return [
      {
        id: 'case-1',
        name: '範例 1',
        input: 'nums = [2,7,11,15], target = 9',
        expected: '[0,1]',
        actual: '',
      },
    ];
  };

  const [testCases, setTestCases] = useState<TestCase[]>(parsedFromData);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showRunner, setShowRunner] = useState(false);
  const [runnerLang, setRunnerLang] = useState('javascript');
  const [runnerCode, setRunnerCode] = useState('');
  const [running, setRunning] = useState(false);
  const [runnerError, setRunnerError] = useState('');
  const [totalTimeMs, setTotalTimeMs] = useState<number | null>(null);

  const handleRunCode = async () => {
    if (!runnerCode.trim()) {
      setRunnerError('請先輸入或貼上解題程式碼');
      return;
    }
    setRunning(true);
    setRunnerError('');
    setTotalTimeMs(null);

    try {
      const res = await fetch('/api/workspace/leetcode/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang: runnerLang,
          code: runnerCode,
          cases: testCases.map((c) => ({
            id: c.id,
            input: c.input,
            expected: c.expected,
          })),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '評測失敗');
      }

      const data = await res.json();
      if (Array.isArray(data.results)) {
        setTestCases((prev) =>
          prev.map((c) => {
            const found = data.results.find((r: any) => r.id === c.id);
            if (found) {
              return { ...c, actual: found.actual || '' };
            }
            return c;
          })
        );
      }
      if (typeof data.totalTimeMs === 'number') {
        setTotalTimeMs(data.totalTimeMs);
      }
    } catch (err) {
      setRunnerError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const updateActual = (id: string, actual: string) => {
    setTestCases((prev) =>
      prev.map((c) => (c.id === id ? { ...c, actual } : c))
    );
  };

  const removeCase = (id: string) => {
    setTestCases((prev) => prev.filter((c) => c.id !== id));
  };

  const addCase = () => {
    const nextNum = testCases.length + 1;
    setTestCases((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${nextNum}`,
        name: `測試 ${nextNum}`,
        input: '',
        expected: '',
        actual: '',
      },
    ]);
  };

  const resetAll = () => {
    setTestCases((prev) => prev.map((c) => ({ ...c, actual: '' })));
    setTotalTimeMs(null);
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const passedCount = testCases.filter(
    (c) =>
      Boolean(c.actual?.trim()) && compareOutputs(c.expected, c.actual || '')
  ).length;
  const executedCount = testCases.filter((c) =>
    Boolean(c.actual?.trim())
  ).length;

  return (
    <section
      className="cms-testcase-container"
      data-component-id={componentId}
      aria-label={title}
    >
      <div className="cms-testcase-header">
        <div className="cms-testcase-title-row">
          <span className="cms-testcase-title">{title}</span>
          {executedCount > 0 && (
            <span
              className={`cms-testcase-summary-pill ${
                passedCount === testCases.length
                  ? 'all-passed'
                  : passedCount === 0
                    ? 'all-failed'
                    : 'partial'
              }`}
            >
              {passedCount} / {testCases.length} 通過
            </span>
          )}
        </div>
        <div className="cms-testcase-actions">
          <button
            type="button"
            className={`cms-testcase-btn ${showRunner ? 'active' : ''}`}
            onClick={() => setShowRunner(!showRunner)}
            title="切換本機程式碼評測執行器"
          >
            <Play size={13} aria-hidden="true" />
            {showRunner ? '收合評測' : '執行測試'}
          </button>
          {executedCount > 0 && (
            <button
              type="button"
              className="cms-testcase-btn"
              onClick={resetAll}
              title="清除實際輸出"
            >
              <RotateCcw size={13} aria-hidden="true" /> 重設
            </button>
          )}
          <button
            type="button"
            className="cms-testcase-btn"
            onClick={addCase}
            title="新增自訂測試案例"
          >
            <Plus size={13} aria-hidden="true" /> 新增測試
          </button>
        </div>
      </div>

      {showRunner && (
        <div
          className="cms-testcase-runner-panel"
          data-testid="code-runner-panel"
        >
          <div className="cms-testcase-runner-toolbar">
            <div className="cms-testcase-runner-lang">
              <Code2 size={14} aria-hidden="true" />
              <select
                value={runnerLang}
                onChange={(e) => setRunnerLang(e.target.value)}
                disabled={running}
                aria-label="選擇解題程式語言"
              >
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
                <option value="python3">Python 3</option>
              </select>
            </div>
            <button
              type="button"
              className="cms-testcase-execute-btn"
              disabled={running || !runnerCode.trim()}
              onClick={handleRunCode}
            >
              <Play size={13} aria-hidden="true" />
              {running ? '執行評測中…' : '執行評測'}
            </button>
            {totalTimeMs !== null && (
              <span className="cms-testcase-time-pill">
                耗時 {totalTimeMs} ms
              </span>
            )}
          </div>

          <textarea
            className="cms-testcase-code-input"
            value={runnerCode}
            onChange={(e) => {
              setRunnerCode(e.target.value);
              setRunnerError('');
            }}
            placeholder={
              runnerLang === 'python3'
                ? '# 請貼上 Python 3 解題程式碼（例如 class Solution 或 def 函式）\nclass Solution:\n    def twoSum(self, nums, target):\n        ...'
                : '// 請貼上 JavaScript / TypeScript 解題程式碼\nfunction twoSum(nums, target) {\n    // 實作解法\n}'
            }
            rows={5}
            disabled={running}
            aria-label="解題程式碼輸入框"
          />

          {runnerError && (
            <div className="cms-testcase-error-box" role="alert">
              <AlertCircle size={14} aria-hidden="true" />
              <span>{runnerError}</span>
            </div>
          )}
        </div>
      )}

      <div className="cms-testcase-list">
        {testCases.map((tc) => {
          const hasActual = Boolean(tc.actual?.trim());
          const isPassed =
            hasActual && compareOutputs(tc.expected, tc.actual || '');
          const statusClass = !hasActual
            ? 'pending'
            : isPassed
              ? 'passed'
              : 'failed';
          const statusLabel = !hasActual
            ? '待比對'
            : isPassed
              ? '✓ 通過'
              : '✗ 不符';

          return (
            <div
              key={tc.id}
              className={`cms-testcase-card ${statusClass}`}
              data-testid={`testcase-${tc.id}`}
            >
              <div className="cms-testcase-card-header">
                <span className="cms-testcase-name">{tc.name}</span>
                <span
                  className={`cms-testcase-status-badge ${statusClass}`}
                  data-status={statusClass}
                >
                  {statusLabel}
                </span>
                <button
                  type="button"
                  className="cms-testcase-remove-btn"
                  onClick={() => removeCase(tc.id)}
                  aria-label={`移除 ${tc.name}`}
                  title="移除此案例"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>

              <div className="cms-testcase-fields">
                <div className="cms-testcase-field">
                  <div className="cms-testcase-field-label">
                    <span>輸入 (Input)</span>
                    <button
                      type="button"
                      className="cms-testcase-copy-btn"
                      onClick={() =>
                        copyToClipboard(tc.input, `${tc.id}-input`)
                      }
                      title="複製輸入"
                      aria-label="複製輸入"
                    >
                      {copiedId === `${tc.id}-input` ? (
                        <Check size={11} aria-hidden="true" />
                      ) : (
                        <Copy size={11} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <pre className="cms-testcase-code">{tc.input || '—'}</pre>
                </div>

                <div className="cms-testcase-field">
                  <div className="cms-testcase-field-label">
                    <span>預期輸出 (Expected)</span>
                    <button
                      type="button"
                      className="cms-testcase-copy-btn"
                      onClick={() =>
                        copyToClipboard(tc.expected, `${tc.id}-expected`)
                      }
                      title="複製預期輸出"
                      aria-label="複製預期輸出"
                    >
                      {copiedId === `${tc.id}-expected` ? (
                        <Check size={11} aria-hidden="true" />
                      ) : (
                        <Copy size={11} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <pre className="cms-testcase-code">{tc.expected || '—'}</pre>
                </div>

                <div className="cms-testcase-field">
                  <div className="cms-testcase-field-label">
                    <label htmlFor={`actual-${tc.id}`}>實際輸出 (Actual)</label>
                    {hasActual && (
                      <button
                        type="button"
                        className="cms-testcase-clear-val-btn"
                        onClick={() => updateActual(tc.id, '')}
                        title="清空"
                        aria-label="清空實際輸出"
                      >
                        <X size={11} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <input
                    id={`actual-${tc.id}`}
                    type="text"
                    className={`cms-testcase-input ${statusClass}`}
                    value={tc.actual ?? ''}
                    placeholder="貼上或輸入執行結果以比對..."
                    onChange={(e) => updateActual(tc.id, e.target.value)}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
