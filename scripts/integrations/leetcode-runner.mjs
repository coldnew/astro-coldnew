// @ts-check
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { compareOutputs } from '../../src/lib/leetcode-testcases';
import { ContentError } from '../content/content-errors.mjs';

/**
 * Parses LeetCode input string (e.g. `nums = [2,7,11,15], target = 9`)
 * into an array of positional JavaScript values to pass to a function.
 *
 * @param {unknown} inputStr
 * @returns {unknown[]}
 */
export function parseLeetCodeInputToArgs(inputStr) {
  if (typeof inputStr !== 'string') return [];
  const trimmed = inputStr.trim();
  if (!trimmed) return [];

  // Match variable assignments `varName = <value>`
  const assignmentRegex = /(?:^|[\n,])\s*([a-zA-Z0-9_]+)\s*=\s*/g;
  const matches = [...trimmed.matchAll(assignmentRegex)];

  if (matches.length > 0) {
    const args = [];
    for (let i = 0; i < matches.length; i++) {
      const match = matches[i];
      const startIdx = match.index + match[0].length;
      const endIdx =
        i + 1 < matches.length ? matches[i + 1].index : trimmed.length;
      let valRaw = trimmed.substring(startIdx, endIdx).trim();
      if (valRaw.endsWith(',')) {
        valRaw = valRaw.slice(0, -1).trim();
      }
      try {
        args.push(JSON.parse(valRaw));
      } catch {
        if (valRaw === 'true') args.push(true);
        else if (valRaw === 'false') args.push(false);
        else if (valRaw === 'null') args.push(null);
        else if (!Number.isNaN(Number(valRaw))) args.push(Number(valRaw));
        else args.push(valRaw);
      }
    }
    return args;
  }

  // Not key=value form, try parse as JSON
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? [parsed] : [parsed];
  } catch {
    return [trimmed];
  }
}

/**
 * Extracts candidate function names from source code.
 *
 * @param {string} code
 */
function extractFunctionCandidates(code) {
  const names = [];
  // function foo(...)
  for (const m of code.matchAll(/(?:async\s+)?function\s+([a-zA-Z0-9_]+)/g)) {
    names.push(m[1]);
  }
  // const foo = ..., var foo = ..., let foo = ...
  for (const m of code.matchAll(
    /(?:const|var|let)\s+([a-zA-Z0-9_]+)\s*=\s*/g
  )) {
    names.push(m[1]);
  }
  // def foo(...)
  for (const m of code.matchAll(/def\s+([a-zA-Z0-9_]+)\s*\(/g)) {
    names.push(m[1]);
  }
  return [...new Set(names)];
}

/**
 * Executes user solution code against test cases with safety constraints.
 *
 * @param {{ lang?: string, code?: string, cases?: any[], timeoutMs?: number }} request
 *   `cases` come from the request body and are checked here
 */
export async function runCodeAgainstCases({
  lang = 'javascript',
  code = '',
  cases = [],
  timeoutMs = 2000,
}) {
  if (!code || typeof code !== 'string' || !code.trim()) {
    throw new ContentError('請輸入欲執行的解題程式碼', 400);
  }
  if (!Array.isArray(cases) || cases.length === 0) {
    throw new ContentError('請至少提供一個測試案例', 400);
  }

  const normalizedLang = lang.toLowerCase();
  const isPython = normalizedLang.includes('python');
  const isJsOrTs =
    normalizedLang.includes('javascript') ||
    normalizedLang.includes('typescript') ||
    normalizedLang === 'js' ||
    normalizedLang === 'ts';

  if (!isPython && !isJsOrTs) {
    throw new ContentError(
      `目前本機快速執行僅支援 JavaScript、TypeScript 與 Python 3，未支援 ${lang}`,
      400
    );
  }

  // Prepare test cases with parsed args
  const processedCases = cases.map((c, idx) => ({
    id: c.id || `case-${idx + 1}`,
    name: c.name || `範例 ${idx + 1}`,
    input: String(c.input || ''),
    expected: String(c.expected || ''),
    args: parseLeetCodeInputToArgs(String(c.input || '')),
  }));

  const candidateNames = extractFunctionCandidates(code);
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lc-runner-'));

  try {
    let cmd;
    let cmdArgs;
    let scriptPath;

    if (isPython) {
      scriptPath = path.join(tmpDir, 'runner.py');
      const pyScript = `import json
import time

# --- USER CODE START ---
${code}
# --- USER CODE END ---

def get_target_function():
    if 'Solution' in globals():
        sol = globals()['Solution']
        if isinstance(sol, type):
            try:
                inst = sol()
                methods = [m for m in dir(inst) if not m.startswith('_') and callable(getattr(inst, m))]
                if methods:
                    return getattr(inst, methods[0])
            except:
                pass
    candidates = ${JSON.stringify(candidateNames)}
    for name in candidates:
        if name in globals() and callable(globals()[name]):
            return globals()[name]
    for name, val in globals().items():
        if not name.startswith('_') and callable(val) and name not in ['json', 'time', 'get_target_function']:
            return val
    return None

fn = get_target_function()
if not fn:
    print(json.dumps({'error': '找不到可執行的 Python 解題函式（例如 Solution 方法或 def 函式）'}))
    exit(0)

raw_cases = json.loads(${JSON.stringify(JSON.stringify(processedCases))})
results = []
total_time = 0

for c in raw_cases:
    args = c['args']
    start = time.perf_counter()
    try:
        res = fn(*args)
        actual = json.dumps(res)
        err = None
    except Exception as e:
        actual = f"Error: {e}"
        err = str(e)
    elapsed = round((time.perf_counter() - start) * 1000)
    total_time += elapsed
    results.append({
        'id': c['id'],
        'actual': actual,
        'timeMs': elapsed,
        'error': err
    })

print(json.dumps({'results': results, 'totalTimeMs': total_time}))
`;
      await writeFile(scriptPath, pyScript, 'utf8');
      cmd = 'python3';
      cmdArgs = [scriptPath];
    } else {
      // JavaScript or TypeScript
      scriptPath = path.join(tmpDir, 'runner.ts');
      const tsScript = `import { performance } from 'node:perf_hooks';

// --- USER CODE START ---
${code}
// --- USER CODE END ---

function getTargetFunction() {
  if (typeof Solution !== 'undefined') {
    if (typeof Solution === 'function') {
      try {
        const inst = new (Solution as any)();
        const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(inst)).filter((m) => m !== 'constructor');
        if (methods.length > 0 && typeof (inst as any)[methods[0]] === 'function') {
          return (inst as any)[methods[0]].bind(inst);
        }
      } catch {}
    }
    if (typeof Solution === 'object' && Solution !== null) {
      const keys = Object.keys(Solution);
      for (const k of keys) {
        if (typeof (Solution as any)[k] === 'function') return (Solution as any)[k];
      }
    }
  }

  const candidateNames = ${JSON.stringify(candidateNames)};
  for (const name of candidateNames) {
    try {
      const fn = eval(name);
      if (typeof fn === 'function') return fn;
    } catch {}
  }
  return null;
}

const targetFn = getTargetFunction();
if (!targetFn) {
  process.stdout.write(JSON.stringify({ error: '找不到可執行的解題函式（例如 Solution 方法或 top-level 函式）' }));
  process.exit(0);
}

const rawCases = ${JSON.stringify(processedCases)};
const results: any[] = [];
let totalTime = 0;

for (const c of rawCases) {
  const args = c.args;
  const start = performance.now();
  let actual: string;
  let error: string | null = null;
  try {
    const res = targetFn(...args);
    actual = JSON.stringify(res !== undefined ? res : null);
  } catch (err: any) {
    error = err?.message || String(err);
    actual = 'Error: ' + error;
  }
  const elapsed = Math.round(performance.now() - start);
  totalTime += elapsed;
  results.push({
    id: c.id,
    actual,
    timeMs: elapsed,
    error,
  });
}

process.stdout.write(JSON.stringify({ results, totalTimeMs: totalTime }));
`;
      await writeFile(scriptPath, tsScript, 'utf8');
      cmd = process.execPath;
      cmdArgs = [
        '--max-old-space-size=64',
        '--experimental-strip-types',
        scriptPath,
      ];
    }

    return await new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      const timer = setTimeout(() => {
        killed = true;
        child.kill('SIGKILL');
        reject(
          new ContentError(
            `程式碼執行逾時（超過 ${timeoutMs}ms），可能存在無窮迴圈或效率過低。`,
            408
          )
        );
      }, timeoutMs);

      const child = spawn(cmd, cmdArgs, {
        cwd: process.cwd(),
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'production',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      child.stdout.on('data', (d) => {
        if (stdout.length < 32768) stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        if (stderr.length < 32768) stderr += d.toString();
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        if (!killed) {
          reject(
            new ContentError(`無法啟動執行環境 (${cmd}): ${err.message}`, 500)
          );
        }
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (killed) return;

        if (code !== 0 && !stdout.trim()) {
          reject(
            new ContentError(
              `程式碼執行失敗 (Exit Code ${code}):\n${stderr.trim() || '未知執行錯誤'}`,
              400
            )
          );
          return;
        }

        try {
          const payload = JSON.parse(stdout.trim());
          if (payload.error) {
            reject(new ContentError(payload.error, 400));
            return;
          }

          // Annotate results with passed status based on compareOutputs
          const results = (payload.results || []).map(
            (/** @type {any} */ r) => {
              const matchingCase = processedCases.find((c) => c.id === r.id);
              const expected = matchingCase ? matchingCase.expected : '';
              const passed =
                !r.error &&
                Boolean(r.actual?.trim()) &&
                compareOutputs(expected, r.actual);
              return {
                id: r.id,
                actual: r.actual,
                passed,
                timeMs: r.timeMs ?? 0,
                error: r.error || null,
              };
            }
          );

          resolve({
            results,
            totalTimeMs: payload.totalTimeMs ?? 0,
          });
        } catch {
          reject(
            new ContentError(
              `無法解析執行器輸出:\n${stdout.slice(0, 500) || stderr.slice(0, 500)}`,
              500
            )
          );
        }
      });
    });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Executes arbitrary code in an isolated child process and captures stdout/stderr.
 * Supports JavaScript, TypeScript, Python 3, C and C++.
 *
 * @param {{ lang?: string, code?: string, stdin?: string, timeoutMs?: number }} request
 */
export async function runSandbox({
  lang = 'javascript',
  code = '',
  stdin = '',
  timeoutMs = 2000,
}) {
  if (!code || typeof code !== 'string' || !code.trim()) {
    throw new ContentError('請輸入欲執行的程式碼', 400);
  }

  const normalizedLang = String(lang).toLowerCase();
  const isPython = normalizedLang.includes('python');
  const isJsOrTs =
    normalizedLang.includes('javascript') ||
    normalizedLang.includes('typescript') ||
    normalizedLang === 'js' ||
    normalizedLang === 'ts';
  const isC = normalizedLang === 'c';
  const isCpp =
    normalizedLang.includes('c++') ||
    normalizedLang === 'cpp' ||
    normalizedLang === 'cc';

  if (!isPython && !isJsOrTs && !isC && !isCpp) {
    throw new ContentError(
      `目前沙盒支援 JavaScript、TypeScript、Python 3、C 與 C++，未支援 ${lang}`,
      400
    );
  }

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lc-sandbox-'));
  try {
    const started = Date.now();
    let cmd;
    /** @type {string[]} */
    let cmdArgs;
    /** @type {string} */
    let scriptPath;

    // C / C++: compile first, then run the binary.
    if (isC || isCpp) {
      const ext = isCpp ? 'cpp' : 'c';
      const compiler = isCpp ? 'g++' : 'gcc';
      const std = isCpp ? 'c++17' : 'c11';
      scriptPath = path.join(tmpDir, `sandbox.${ext}`);
      const binary = path.join(tmpDir, 'sandbox');
      await writeFile(scriptPath, code, 'utf8');

      const compile = await new Promise((resolve) => {
        let stderr = '';
        let stdout = '';
        const child = spawn(
          compiler,
          [`-O2`, `-std=${std}`, scriptPath, '-o', binary],
          {
            cwd: tmpDir,
            env: { PATH: process.env.PATH },
            stdio: ['ignore', 'pipe', 'pipe'],
          }
        );
        const timer = setTimeout(
          () => {
            try {
              child.kill('SIGKILL');
            } catch {}
            resolve({ code: 124, stdout, stderr: `${stderr}\n編譯逾時` });
          },
          Math.max(timeoutMs, 5000)
        );
        child.stdout.on('data', (d) => {
          stdout += d.toString();
        });
        child.stderr.on('data', (d) => {
          stderr += d.toString();
        });
        child.on('error', (err) => {
          clearTimeout(timer);
          resolve({ code: 1, stdout, stderr: err.message });
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({ code: code ?? 0, stdout, stderr });
        });
      });

      if (compile.code !== 0) {
        return {
          stdout: compile.stdout.trimEnd(),
          stderr: compile.stderr.trimEnd(),
          exitCode: compile.code,
          timeMs: Date.now() - started,
        };
      }

      cmd = binary;
      cmdArgs = [];
    } else if (isPython) {
      scriptPath = path.join(tmpDir, 'sandbox.py');
      await writeFile(scriptPath, code, 'utf8');
      cmd = 'python3';
      cmdArgs = [scriptPath];
    } else {
      const ext = normalizedLang.includes('typescript') ? 'ts' : 'js';
      scriptPath = path.join(tmpDir, `sandbox.${ext}`);
      await writeFile(scriptPath, code, 'utf8');
      cmd = process.execPath;
      cmdArgs =
        ext === 'ts'
          ? [
              '--max-old-space-size=64',
              '--experimental-strip-types',
              scriptPath,
            ]
          : ['--max-old-space-size=64', scriptPath];
    }

    return await new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      const timer = setTimeout(() => {
        killed = true;
        try {
          child.kill('SIGKILL');
        } catch {}
        reject(
          new ContentError(
            `程式碼執行逾時（超過 ${timeoutMs}ms），可能存在無窮迴圈。`,
            408
          )
        );
      }, timeoutMs);

      const child = spawn(cmd, cmdArgs, {
        cwd: tmpDir,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'production',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      child.stdin.write(stdin || '');
      child.stdin.end();

      child.stdout.on('data', (d) => {
        if (stdout.length < 32768) stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        if (stderr.length < 32768) stderr += d.toString();
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        if (!killed) {
          reject(
            new ContentError(`無法啟動執行環境 (${cmd}): ${err.message}`, 500)
          );
        }
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (killed) return;
        resolve({
          stdout: stdout.trimEnd(),
          stderr: stderr.trimEnd(),
          exitCode: code ?? 0,
          timeMs: Date.now() - started,
        });
      });
    });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Compiles and runs C/C++/Rust source in a WebAssembly sandbox via Wasmtime.
 *
 * @param {{ lang?: string, code?: string, stdin?: string, timeoutMs?: number }} request
 */
export async function runWasmSandbox({
  lang = 'c',
  code = '',
  stdin = '',
  timeoutMs = 2000,
}) {
  if (!code || typeof code !== 'string' || !code.trim()) {
    throw new ContentError('請輸入欲執行的程式碼', 400);
  }

  const normalizedLang = String(lang).toLowerCase();
  const isRust = normalizedLang === 'rust' || normalizedLang === 'rs';
  const isCpp =
    normalizedLang.includes('c++') ||
    normalizedLang === 'cpp' ||
    normalizedLang === 'cc';
  const isC = normalizedLang === 'c';

  if (!isRust && !isCpp && !isC) {
    throw new ContentError(`Wasm 沙盒支援 C、C++ 與 Rust，未支援 ${lang}`, 400);
  }

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lc-wasm-'));
  try {
    const started = Date.now();
    const sourceExt = isRust ? 'rs' : isCpp ? 'cpp' : 'c';
    const sourcePath = path.join(tmpDir, `sandbox.${sourceExt}`);
    const wasmPath = path.join(tmpDir, 'sandbox.wasm');
    await writeFile(sourcePath, code, 'utf8');

    // Compile to WebAssembly.
    let compiler;
    let compilerArgs;
    if (isRust) {
      compiler = 'rustc';
      compilerArgs = [
        '--target',
        'wasm32-wasip1',
        '-O',
        '-o',
        wasmPath,
        sourcePath,
      ];
    } else if (isCpp) {
      compiler = 'zig';
      compilerArgs = [
        'c++',
        '-target',
        'wasm32-wasi',
        '-O2',
        '-o',
        wasmPath,
        sourcePath,
      ];
    } else {
      compiler = 'zig';
      compilerArgs = [
        'cc',
        '-target',
        'wasm32-wasi',
        '-O2',
        '-o',
        wasmPath,
        sourcePath,
      ];
    }

    const compileResult = await new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      const child = spawn(compiler, compilerArgs, {
        cwd: tmpDir,
        env: { PATH: process.env.PATH, HOME: process.env.HOME },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {}
        resolve({ code: 124, stdout, stderr: stderr + '\n編譯逾時' });
      }, 15000);
      child.stdout.on('data', (d) => {
        stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        stderr += d.toString();
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ code: 1, stdout, stderr: err.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code: code ?? 0, stdout, stderr });
      });
    });

    if (compileResult.code !== 0) {
      return {
        stdout: compileResult.stdout.trimEnd(),
        stderr: compileResult.stderr.trimEnd(),
        exitCode: compileResult.code,
        timeMs: Date.now() - started,
        mode: 'wasm',
      };
    }

    // Run in Wasmtime (no filesystem/network by default).
    return await new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      const timer = setTimeout(() => {
        killed = true;
        try {
          child.kill('SIGKILL');
        } catch {}
        reject(
          new ContentError(
            `Wasm 執行逾時（超過 ${timeoutMs}ms），可能存在無窮迴圈。`,
            408
          )
        );
      }, timeoutMs);

      const child = spawn('wasmtime', [wasmPath], {
        cwd: tmpDir,
        env: { PATH: process.env.PATH, HOME: process.env.HOME },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      child.stdin.write(stdin || '');
      child.stdin.end();

      child.stdout.on('data', (d) => {
        if (stdout.length < 32768) stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        if (stderr.length < 32768) stderr += d.toString();
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        if (!killed) {
          reject(new ContentError(`無法啟動 Wasmtime: ${err.message}`, 500));
        }
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (killed) return;
        resolve({
          stdout: stdout.trimEnd(),
          stderr: stderr.trimEnd(),
          exitCode: code ?? 0,
          timeMs: Date.now() - started,
          mode: 'wasm',
        });
      });
    });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
