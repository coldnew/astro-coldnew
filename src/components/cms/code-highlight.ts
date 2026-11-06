export { highlightCode } from '../../lib/code-highlighter';

/** A language change must not reprint the body, closing fence or metadata. */
export function replaceCodeLanguage(source: string, language: string) {
  if (!/^[\w+-]+$/.test(language)) throw new Error('Invalid code language');
  const opening = /^(`{3,}|~{3,})([ \t]*)([^\s\r\n]*)([^\r\n]*)/.exec(source);
  if (!opening) throw new Error('Missing code fence');
  return `${opening[1]}${opening[2]}${language}${opening[4]}${source.slice(opening[0].length)}`;
}

export function indentCode(
  value: string,
  start: number,
  end: number,
  outdent: boolean
) {
  if (start === end && !outdent)
    return {
      value: `${value.slice(0, start)}  ${value.slice(end)}`,
      start: start + 2,
      end: end + 2,
    };
  const first = value.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = value.indexOf('\n', end);
  const last =
    start === end
      ? lineEnd < 0
        ? value.length
        : lineEnd
      : end > start && value[end - 1] === '\n'
        ? end - 1
        : end;
  const segment = value.slice(first, last).split('\n');
  let delta = 0,
    firstDelta = 0;
  const changed = segment
    .map((line, index) => {
      const remove = outdent ? /^(?: {1,2}|\t)/.exec(line)?.[0].length || 0 : 0;
      const amount = outdent ? -remove : 2;
      delta += amount;
      if (!index) firstDelta = amount;
      return outdent ? line.slice(remove) : `  ${line}`;
    })
    .join('\n');
  return {
    value: value.slice(0, first) + changed + value.slice(last),
    start: Math.max(first, start + firstDelta),
    end: Math.max(first, end + delta),
  };
}
