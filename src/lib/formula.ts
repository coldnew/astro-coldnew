/**
 * Database formulas: a small, safe expression language (no `eval`, no
 * access to anything but the row's values). Syntax errors name the
 * character position; runtime problems produce an error value instead of
 * throwing, so one bad formula never breaks a table.
 *
 *   prop("價格") * prop("數量")
 *   if(prop("完成"), "✓", concat("剩 ", dateBetween(prop("期限"), today(), "days"), " 天"))
 */
export type FormulaValue = string | number | boolean | null | string[];

type Token =
  | { kind: 'number'; value: number; at: number }
  | { kind: 'string'; value: string; at: number }
  | { kind: 'name'; value: string; at: number }
  | { kind: 'op'; value: string; at: number }
  | { kind: 'end'; at: number };

type Node =
  | { kind: 'literal'; value: FormulaValue }
  | { kind: 'call'; name: string; args: Node[]; at: number }
  | { kind: 'unary'; op: string; arg: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node };

export class FormulaError extends Error {
  /** Zero-based position in the formula. */
  at: number;
  constructor(message: string, at: number) {
    super(`第 ${at + 1} 個字元：${message}`);
    this.at = at;
  }
}

const OPS = [
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '(',
  ')',
  ',',
  '!',
];

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (/\s/.test(char)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      const match = /^\d*\.?\d+(?:e[+-]?\d+)?/i.exec(source.slice(i));
      if (!match) throw new FormulaError('數字格式錯誤', i);
      tokens.push({ kind: 'number', value: Number(match[0]), at: i });
      i += match[0].length;
      continue;
    }
    if (char === '"' || char === "'" || char === '「') {
      const close = char === '「' ? '」' : char;
      let value = '';
      let j = i + 1;
      while (j < source.length && source[j] !== close) {
        if (source[j] === '\\' && j + 1 < source.length) j++;
        value += source[j];
        j++;
      }
      if (j >= source.length) throw new FormulaError('字串沒有結束的引號', i);
      tokens.push({ kind: 'string', value, at: i });
      i = j + 1;
      continue;
    }
    const name = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(source.slice(i));
    if (name) {
      tokens.push({ kind: 'name', value: name[0], at: i });
      i += name[0].length;
      continue;
    }
    const op = OPS.find((candidate) => source.startsWith(candidate, i));
    if (!op) throw new FormulaError(`無法辨識「${char}」`, i);
    tokens.push({ kind: 'op', value: op, at: i });
    i += op.length;
  }
  tokens.push({ kind: 'end', at: source.length });
  return tokens;
}

const PRECEDENCE: Record<string, number> = {
  '||': 1,
  or: 1,
  '&&': 2,
  and: 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '>': 4,
  '<=': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
};

/** Parses a formula; throws FormulaError with the position on bad syntax. */
export function parseFormula(source: string): Node {
  const tokens = tokenize(source);
  let index = 0;
  const peek = () => tokens[index];
  const next = () => tokens[index++];
  const operator = (token: Token) =>
    token.kind === 'op'
      ? token.value
      : token.kind === 'name' && (token.value === 'and' || token.value === 'or')
        ? token.value
        : '';
  const expect = (value: string) => {
    const token = next();
    if (token.kind !== 'op' || token.value !== value)
      throw new FormulaError(`這裡需要「${value}」`, token.at);
  };
  function primary(): Node {
    const token = next();
    if (token.kind === 'number' || token.kind === 'string')
      return { kind: 'literal', value: token.value };
    if (token.kind === 'op' && token.value === '(') {
      const inner = expression(0);
      expect(')');
      return inner;
    }
    if (token.kind === 'op' && (token.value === '-' || token.value === '!'))
      return { kind: 'unary', op: token.value, arg: primary() };
    if (token.kind === 'name') {
      if (token.value === 'true' || token.value === 'false')
        return { kind: 'literal', value: token.value === 'true' };
      if (token.value === 'not')
        return { kind: 'unary', op: '!', arg: primary() };
      const after = peek();
      if (after.kind !== 'op' || after.value !== '(')
        throw new FormulaError(
          `「${token.value}」後面需要括號，屬性請用 prop("名稱")`,
          after.at
        );
      next();
      const args: Node[] = [];
      if (
        !(peek().kind === 'op' && (peek() as { value: string }).value === ')')
      ) {
        do args.push(expression(0));
        while (
          peek().kind === 'op' &&
          (peek() as { value: string }).value === ',' &&
          next()
        );
      }
      expect(')');
      return { kind: 'call', name: token.value, args, at: token.at };
    }
    throw new FormulaError(
      token.kind === 'end'
        ? '公式在這裡意外結束'
        : '這裡需要數值、字串、屬性或函式',
      token.at
    );
  }
  function expression(min: number): Node {
    let left = primary();
    for (;;) {
      const op = operator(peek());
      const precedence = PRECEDENCE[op];
      if (!precedence || precedence <= min) return left;
      next();
      left = { kind: 'binary', op, left, right: expression(precedence) };
    }
  }
  const tree = expression(0);
  const rest = peek();
  if (rest.kind !== 'end')
    throw new FormulaError('公式在這裡多出內容', rest.at);
  return tree;
}

const DAY_MS = 86400000;
const toDay = (value: unknown) => {
  const text = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [y, m, d] = text.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const dayText = (date: Date) => date.toISOString().slice(0, 10);
const text = (value: FormulaValue) =>
  value === null
    ? ''
    : Array.isArray(value)
      ? value.join(', ')
      : typeof value === 'boolean'
        ? value
          ? 'true'
          : 'false'
        : String(value);
const number = (value: FormulaValue) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const truthy = (value: FormulaValue) =>
  Array.isArray(value)
    ? value.length > 0
    : value !== null && value !== '' && value !== 0 && value !== false;
const empty = (value: FormulaValue) =>
  value === null || value === '' || (Array.isArray(value) && !value.length);

/** Only plain values enter a formula, whatever the caller's lookup returns. */
function plainValue(value: unknown): FormulaValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value) && value.every((item) => typeof item === 'string'))
    return value;
  return null;
}

type Context = { prop: (name: string) => FormulaValue; today: string };

class RuntimeError extends Error {}

const FUNCTIONS: Record<
  string,
  (args: FormulaValue[], context: Context) => FormulaValue
> = {
  prop: ([name], context) => plainValue(context.prop(text(name))),
  if: ([condition, a = null, b = null]) => (truthy(condition) ? a : b),
  concat: (args) => args.map(text).join(''),
  length: ([value]) =>
    Array.isArray(value) ? value.length : text(value).length,
  lower: ([value]) => text(value).toLowerCase(),
  upper: ([value]) => text(value).toUpperCase(),
  contains: ([value, part]) =>
    Array.isArray(value)
      ? value.includes(text(part))
      : text(value).includes(text(part)),
  empty: ([value]) => empty(value),
  format: ([value]) => text(value),
  toNumber: ([value]) => number(value),
  abs: ([value]) =>
    number(value) === null ? null : Math.abs(number(value) as number),
  floor: ([value]) =>
    number(value) === null ? null : Math.floor(number(value) as number),
  ceil: ([value]) =>
    number(value) === null ? null : Math.ceil(number(value) as number),
  round: ([value, digits = 0]) => {
    const n = number(value);
    if (n === null) return null;
    const factor = 10 ** (number(digits) ?? 0);
    return Math.round(n * factor) / factor;
  },
  min: (args) => {
    const list = args.map(number).filter((n): n is number => n !== null);
    return list.length ? Math.min(...list) : null;
  },
  max: (args) => {
    const list = args.map(number).filter((n): n is number => n !== null);
    return list.length ? Math.max(...list) : null;
  },
  sum: (args) =>
    args
      .flatMap((arg) => (Array.isArray(arg) ? arg : [arg]))
      .reduce<number>(
        (total, value) => total + (number(value as FormulaValue) ?? 0),
        0
      ),
  today: (_, context) => context.today,
  dateAdd: ([date, amount, unit = 'days']) => {
    const day = toDay(date);
    const n = number(amount);
    if (!day || n === null) return null;
    if (text(unit) === 'months') day.setUTCMonth(day.getUTCMonth() + n);
    else if (text(unit) === 'years')
      day.setUTCFullYear(day.getUTCFullYear() + n);
    else
      day.setUTCDate(day.getUTCDate() + n * (text(unit) === 'weeks' ? 7 : 1));
    return dayText(day);
  },
  dateBetween: ([a, b, unit = 'days']) => {
    const x = toDay(a);
    const y = toDay(b);
    if (!x || !y) return null;
    const days = Math.round((x.getTime() - y.getTime()) / DAY_MS);
    if (text(unit) === 'weeks') return Math.trunc(days / 7);
    if (text(unit) === 'months')
      return (
        (x.getUTCFullYear() - y.getUTCFullYear()) * 12 +
        x.getUTCMonth() -
        y.getUTCMonth()
      );
    if (text(unit) === 'years') return x.getUTCFullYear() - y.getUTCFullYear();
    return days;
  },
};
export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

function evaluate(node: Node, context: Context): FormulaValue {
  if (node.kind === 'literal') return node.value;
  if (node.kind === 'unary') {
    const value = evaluate(node.arg, context);
    if (node.op === '!') return !truthy(value);
    const n = number(value);
    return n === null ? null : -n;
  }
  if (node.kind === 'call') {
    // Own names only: `constructor` and friends are not functions here.
    const fn = Object.hasOwn(FUNCTIONS, node.name)
      ? FUNCTIONS[node.name]
      : undefined;
    if (!fn) throw new RuntimeError(`沒有函式「${node.name}」`);
    // `if` only evaluates the branch it returns.
    if (node.name === 'if')
      return truthy(
        evaluate(node.args[0] ?? { kind: 'literal', value: null }, context)
      )
        ? evaluate(node.args[1] ?? { kind: 'literal', value: null }, context)
        : evaluate(node.args[2] ?? { kind: 'literal', value: null }, context);
    return fn(
      node.args.map((arg) => evaluate(arg, context)),
      context
    );
  }
  const left = evaluate(node.left, context);
  if (node.op === '&&' || node.op === 'and')
    return truthy(left) && truthy(evaluate(node.right, context));
  if (node.op === '||' || node.op === 'or')
    return truthy(left) || truthy(evaluate(node.right, context));
  const right = evaluate(node.right, context);
  switch (node.op) {
    case '+': {
      const a = number(left);
      const b = number(right);
      // Numbers add; anything else joins as text, like Notion.
      if (
        typeof left !== 'string' &&
        typeof right !== 'string' &&
        a !== null &&
        b !== null
      )
        return a + b;
      return text(left) + text(right);
    }
    case '-':
    case '*':
    case '/':
    case '%': {
      const a = number(left);
      const b = number(right);
      if (a === null || b === null) return null;
      if ((node.op === '/' || node.op === '%') && b === 0)
        throw new RuntimeError('不能除以 0');
      return node.op === '-'
        ? a - b
        : node.op === '*'
          ? a * b
          : node.op === '/'
            ? a / b
            : a % b;
    }
    case '==':
      return text(left) === text(right);
    case '!=':
      return text(left) !== text(right);
    default: {
      const a = number(left);
      const b = number(right);
      const [x, y] =
        a !== null && b !== null && typeof left !== 'string'
          ? [a, b]
          : [text(left), text(right)];
      return node.op === '<'
        ? x < y
        : node.op === '>'
          ? x > y
          : node.op === '<='
            ? x <= y
            : x >= y;
    }
  }
}

/**
 * The formula's value for one row, or an error message. Properties are
 * read through `prop`; nothing else is reachable.
 */
export function runFormula(
  source: string,
  prop: (name: string) => FormulaValue,
  today: string
): { value: FormulaValue; error?: string } {
  try {
    const value = evaluate(parseFormula(source), { prop, today });
    return {
      value:
        typeof value === 'number' && !Number.isFinite(value) ? null : value,
    };
  } catch (error) {
    return {
      value: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
