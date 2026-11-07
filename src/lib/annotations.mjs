/** V2 views never rewrite unknown or legacy source entries just by reading them. */
export function annotationTarget(value) {
  if (value === undefined) return { type: 'page' };
  if (!value || typeof value !== 'object') return undefined;
  if (value.type === 'page') return value;
  if (
    value.type !== 'text' ||
    !value.quote ||
    typeof value.quote.exact !== 'string' ||
    !value.quote.exact.trim()
  )
    return undefined;
  if (
    value.quote.prefix !== undefined &&
    typeof value.quote.prefix !== 'string'
  )
    return undefined;
  if (
    value.quote.suffix !== undefined &&
    typeof value.quote.suffix !== 'string'
  )
    return undefined;
  return value;
}
export function readAnnotations(values) {
  if (!Array.isArray(values)) return [];
  const ids = new Map();
  for (const entry of values)
    if (entry && typeof entry === 'object' && typeof entry.id === 'string')
      ids.set(entry.id, (ids.get(entry.id) ?? 0) + 1);
  return values.map((raw, index) => {
    const entry = raw && typeof raw === 'object' ? raw : {};
    const id =
      typeof entry.id === 'string' && entry.id.trim() ? entry.id : null;
    const target = annotationTarget(entry.target);
    const text = typeof entry.text === 'string' ? entry.text : '';
    const supported = Boolean(
      id &&
        ids.get(id) === 1 &&
        typeof entry.text === 'string' &&
        target &&
        (entry.status === undefined ||
          ['open', 'resolved'].includes(entry.status)) &&
        (entry.version === undefined || entry.version === 2)
    );
    return {
      raw,
      index,
      id,
      text,
      target,
      supported,
      resolved: entry.status === 'resolved',
      exported: entry.export === true,
      createdAt:
        typeof entry.createdAt === 'string' ? entry.createdAt : undefined,
    };
  });
}
export function createAnnotation({
  id,
  text,
  target = { type: 'page' },
  now = new Date().toISOString(),
}) {
  if (typeof id !== 'string' || !id.trim()) throw new Error('批注缺少穩定 ID');
  if (typeof text !== 'string' || !text.trim())
    throw new Error('請先寫下想法，空白批注不會儲存');
  if (!annotationTarget(target)) throw new Error('批注目標無法辨識');
  return {
    id,
    version: 2,
    text: text.trim(),
    target,
    status: 'open',
    export: false,
    createdAt: now,
    updatedAt: now,
  };
}
/** Patch only the selected record, preserving unknown keys, ordering and siblings. */
export function reviseAnnotation(
  values,
  id,
  patch,
  now = new Date().toISOString()
) {
  const entries = readAnnotations(values);
  const matches = entries.filter((entry) => entry.id === id);
  if (matches.length !== 1 || !matches[0].supported)
    throw new Error('批注無法安全修改，原始紀錄已保留');
  if (
    patch.text !== undefined &&
    (typeof patch.text !== 'string' || !patch.text.trim())
  )
    throw new Error('批注不能為空白');
  if (
    patch.status !== undefined &&
    !['open', 'resolved'].includes(patch.status)
  )
    throw new Error('批注狀態無法辨識');
  if (patch.target !== undefined && !annotationTarget(patch.target))
    throw new Error('批注目標無法辨識');
  const selected = matches[0];
  return values.map((entry, index) =>
    index !== selected.index
      ? entry
      : {
          ...entry,
          ...patch,
          id,
          version: 2,
          text: patch.text !== undefined ? patch.text.trim() : selected.text,
          target: patch.target ?? selected.target,
          updatedAt: now,
        }
  );
}
