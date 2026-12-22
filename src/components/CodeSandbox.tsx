import { Play } from 'lucide-react';
import { useState } from 'react';

export type CodeSandboxProps = {
  lang?: string;
  code?: string;
  stdin?: string;
};

export function CodeSandbox({
  lang: initialLang = 'javascript',
  code: initialCode = '',
  stdin: initialStdin = '',
}: CodeSandboxProps) {
  const [lang, setLang] = useState(initialLang);
  const [useWasm, setUseWasm] = useState(false);
  const [code, setCode] = useState(
    initialCode || '// 在此輸入程式碼\nconsole.log("Hello, sandbox!");'
  );
  const [stdin, setStdin] = useState(initialStdin);
  const [running, setRunning] = useState(false);
  const [stdout, setStdout] = useState('');
  const [stderr, setStderr] = useState('');
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [timeMs, setTimeMs] = useState<number | null>(null);
  const [error, setError] = useState('');

  const run = async () => {
    setRunning(true);
    setError('');
    setStdout('');
    setStderr('');
    setExitCode(null);
    setTimeMs(null);
    const wasmLangs = ['c', 'cpp', 'rust'];
    const endpoint =
      useWasm && wasmLangs.includes(lang)
        ? '/api/workspace/leetcode/wasm'
        : '/api/workspace/leetcode/sandbox';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang, code, stdin }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '沙盒執行失敗');
      }
      const data = await res.json();
      setStdout(data.stdout || '');
      setStderr(data.stderr || '');
      setExitCode(typeof data.exitCode === 'number' ? data.exitCode : 0);
      setTimeMs(typeof data.timeMs === 'number' ? data.timeMs : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="cms-code-sandbox" aria-label="程式碼沙盒">
      <div className="cms-code-sandbox-toolbar">
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          disabled={running}
          aria-label="沙盒程式語言"
        >
          <option value="javascript">JavaScript</option>
          <option value="typescript">TypeScript</option>
          <option value="python3">Python 3</option>
          <option value="c">C</option>
          <option value="cpp">C++</option>
          <option value="rust">Rust</option>
        </select>
        <label className="cms-code-sandbox-wasm-toggle">
          <input
            type="checkbox"
            checked={useWasm}
            onChange={(e) => setUseWasm(e.target.checked)}
            disabled={running}
          />
          WebAssembly 隔離
        </label>
        <button
          type="button"
          className="cms-testcase-execute-btn"
          disabled={running || !code.trim()}
          onClick={() => void run()}
        >
          <Play size={13} aria-hidden="true" />
          {running ? '執行中…' : '執行'}
        </button>
        {timeMs !== null && (
          <span className="cms-testcase-time-pill">耗時 {timeMs} ms</span>
        )}
        {exitCode !== null && (
          <span className="cms-testcase-time-pill">Exit {exitCode}</span>
        )}
      </div>

      <textarea
        className="cms-testcase-code-input"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        disabled={running}
        rows={8}
        aria-label="沙盒程式碼"
      />

      <label className="cms-code-sandbox-stdin">
        <span>標準輸入 (stdin)</span>
        <textarea
          className="cms-testcase-code-input"
          value={stdin}
          onChange={(e) => setStdin(e.target.value)}
          disabled={running}
          rows={3}
          placeholder="可選：提供程式標準輸入"
        />
      </label>

      {error && (
        <div className="cms-testcase-error-box" role="alert">
          <span>{error}</span>
        </div>
      )}

      {(stdout || stderr) && (
        <div className="cms-code-sandbox-output">
          {stdout && (
            <div>
              <strong>stdout</strong>
              <pre>{stdout}</pre>
            </div>
          )}
          {stderr && (
            <div>
              <strong>stderr</strong>
              <pre className="cms-code-sandbox-stderr">{stderr}</pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
