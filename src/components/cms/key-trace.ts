/**
 * Temporary diagnostics for iOS IME + Enter: opt in with `?keytrace=1`.
 * Records key, composition and input events with the caret's block, and
 * sends them to the notes server log. Remove once the iOS bug is fixed.
 */
const KEY = 'notes-key-trace';

type Row = Record<string, string | number | boolean | null>;

function enabled() {
  try {
    const flag = new URLSearchParams(location.search).get('keytrace');
    if (flag === '1') sessionStorage.setItem(KEY, '1');
    if (flag === '0') sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function caret(): Row {
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  const element =
    node?.nodeType === 1 ? (node as Element) : node?.parentElement;
  const block = element?.closest('[data-yoopta-block-id]');
  const blocks = document.querySelectorAll(
    '.yoopta-editor [data-yoopta-block-id]'
  );
  return {
    block: block?.getAttribute('data-yoopta-block-id')?.slice(0, 8) ?? null,
    index: block ? Array.prototype.indexOf.call(blocks, block) : -1,
    text: (block?.textContent ?? '').slice(0, 30),
    offset: selection?.anchorOffset ?? -1,
    blocks: blocks.length,
  };
}

export function startKeyTrace() {
  if (!enabled()) return;
  const start = performance.now();
  let rows: Row[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    if (!rows.length) return;
    const body = JSON.stringify({ ua: navigator.userAgent, rows });
    rows = [];
    void fetch('/api/workspace/key-trace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  };
  const record = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest('.yoopta-editor')) return;
    const key = event as KeyboardEvent;
    const input = event as InputEvent;
    const row: Row = {
      t: Math.round(performance.now() - start),
      type: event.type,
      key: key.key ?? null,
      keyCode: key.keyCode ?? null,
      composing: key.isComposing ?? input.isComposing ?? null,
      inputType: input.inputType ?? null,
      data: typeof input.data === 'string' ? input.data.slice(0, 20) : null,
      prevented: event.defaultPrevented,
      ...caret(),
    };
    rows.push(row);
    // After the event's handlers ran: did one cancel it, and what changed?
    requestAnimationFrame(() => {
      rows.push({
        t: Math.round(performance.now() - start),
        type: `${event.type}:after`,
        prevented: event.defaultPrevented,
        ...caret(),
      });
      clearTimeout(timer);
      timer = setTimeout(flush, 1500);
    });
  };
  for (const type of [
    'keydown',
    'keyup',
    'beforeinput',
    'input',
    'compositionstart',
    'compositionupdate',
    'compositionend',
  ])
    document.addEventListener(type, record, true);
  addEventListener('pagehide', flush);
  const badge = document.createElement('div');
  badge.textContent = '按鍵追蹤中（?keytrace=0 關閉）';
  badge.setAttribute('role', 'status');
  badge.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:99999;padding:3px 8px;border-radius:999px;background:#d9730d;color:#fff;font:12px -apple-system,sans-serif;pointer-events:none';
  const show = () => document.body.append(badge);
  if (document.body) show();
  else addEventListener('DOMContentLoaded', show);
}
