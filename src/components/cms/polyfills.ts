// Polyfills for older iOS Safari.
try {
  if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = (value: any) => {
      if (value === undefined) return undefined;
      try {
        return JSON.parse(JSON.stringify(value));
      } catch {
        return value;
      }
    };
  }
} catch (e) {
  console.error('structuredClone polyfill failed', e);
}
try {
  if (typeof (Object as any).hasOwn !== 'function') {
    (Object as any).hasOwn = (obj: any, key: PropertyKey) =>
      // biome-ignore lint/suspicious/noPrototypeBuiltins: this polyfills Object.hasOwn itself.
      Object.prototype.hasOwnProperty.call(obj, key);
  }
} catch (e) {
  console.error('hasOwn polyfill failed', e);
}
try {
  if (typeof Array.prototype.at !== 'function') {
    (Array.prototype as any).at = function (index: number) {
      const len = this.length;
      const i = index < 0 ? len + index : index;
      return i >= 0 && i < len ? this[i] : undefined;
    };
  }
  if (typeof (String.prototype as any).at !== 'function') {
    (String.prototype as any).at = function (index: number) {
      const len = this.length;
      const i = index < 0 ? len + index : index;
      return i >= 0 && i < len ? this[i] : undefined;
    };
  }
} catch (e) {
  console.error('at polyfill failed', e);
}
try {
  if (typeof String.prototype.replaceAll !== 'function') {
    (String.prototype as any).replaceAll = function (
      search: string | RegExp,
      replace: string | ((...a: any[]) => string)
    ) {
      if (search instanceof RegExp) {
        if (!search.global)
          throw new TypeError('replaceAll requires global regex');
        return this.replace(search, replace as any);
      }
      return this.split(search as string).join(
        typeof replace === 'function'
          ? (replace as any)(search as string)
          : (replace as string)
      );
    };
  }
} catch (e) {
  console.error('replaceAll polyfill failed', e);
}
try {
  if (typeof (AbortSignal as any).timeout !== 'function') {
    (AbortSignal as any).timeout = (ms: number) => {
      const controller = new AbortController();
      setTimeout(() => {
        try {
          controller.abort(new DOMException('TimeoutError', 'TimeoutError'));
        } catch {
          controller.abort();
        }
      }, ms);
      return controller.signal;
    };
  }
  if (typeof (AbortSignal as any).any !== 'function') {
    (AbortSignal as any).any = (signals: AbortSignal[]) => {
      const controller = new AbortController();
      const onAbort = (s: AbortSignal) => {
        if (!controller.signal.aborted) controller.abort(s.reason);
      };
      for (const s of signals) {
        if (s.aborted) {
          controller.abort(s.reason);
          break;
        }
        s.addEventListener('abort', () => onAbort(s), { once: true });
      }
      return controller.signal;
    };
  }
} catch (e) {
  console.error('AbortSignal polyfill failed', e);
}
