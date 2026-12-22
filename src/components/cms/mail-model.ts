import { parseKnowledge } from '../../lib/knowledge-syntax';

export type MailCardSnapshot = {
  from: string;
  subject?: string;
  date?: string;
  sourceUrl?: string;
  lang?: string;
  translation?: string;
  text: string;
  align?: string;
  width?: string;
};

const MAIL_LANG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;

export function validateMailCard(value: unknown): MailCardSnapshot {
  const card = value as MailCardSnapshot;
  if (!card || typeof card !== 'object') throw new Error('郵件資料無效');
  if (
    typeof card.from !== 'string' ||
    !card.from.trim() ||
    card.from.length > 200
  )
    throw new Error('郵件寄件者無效');
  if (
    card.subject !== undefined &&
    (typeof card.subject !== 'string' || card.subject.length > 300)
  )
    throw new Error('郵件主旨無效');
  if (
    card.date !== undefined &&
    (typeof card.date !== 'string' || card.date.length > 100)
  )
    throw new Error('郵件日期無效');
  if (
    card.sourceUrl !== undefined &&
    (typeof card.sourceUrl !== 'string' || card.sourceUrl.length > 2048)
  )
    throw new Error('郵件來源無效');
  if (
    card.lang !== undefined &&
    (typeof card.lang !== 'string' || !MAIL_LANG.test(card.lang))
  )
    throw new Error('郵件語言格式無效');
  if (
    card.translation !== undefined &&
    (typeof card.translation !== 'string' || card.translation.length > 50000)
  )
    throw new Error('郵件翻譯格式無效');
  if (
    typeof card.text !== 'string' ||
    !card.text.trim() ||
    card.text.length > 50000
  )
    throw new Error('郵件內容無效');
  if (
    card.align !== undefined &&
    !['left', 'center', 'right'].includes(card.align)
  )
    throw new Error('郵件對齊格式無效');
  if (
    card.width !== undefined &&
    !['compact', 'wide', 'full'].includes(card.width)
  )
    throw new Error('郵件寬度格式無效');
  return {
    from: card.from,
    ...(card.subject?.trim() ? { subject: card.subject } : {}),
    ...(card.date?.trim() ? { date: card.date } : {}),
    ...(card.sourceUrl?.trim() ? { sourceUrl: card.sourceUrl } : {}),
    ...(card.lang ? { lang: card.lang } : {}),
    ...(card.translation?.trim() ? { translation: card.translation } : {}),
    text: card.text,
    ...(card.align ? { align: card.align } : {}),
    ...(card.width ? { width: card.width } : {}),
  };
}

const quote = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;');

export function writeMailCard(value: MailCardSnapshot) {
  const card = validateMailCard(value);
  const attrs = [
    `from="${quote(card.from)}"`,
    card.subject ? `subject="${quote(card.subject)}"` : '',
    card.date ? `date="${quote(card.date)}"` : '',
    card.sourceUrl ? `sourceUrl="${quote(card.sourceUrl)}"` : '',
    card.lang ? `lang="${card.lang}"` : '',
    card.translation ? `translation="${quote(card.translation)}"` : '',
    card.align ? `align="${card.align}"` : '',
    card.width ? `width="${card.width}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const body = card.text;
  return `<MailCard ${attrs}>\n\n${body}\n\n</MailCard>`;
}

export function setMailCardLayout(
  source: string,
  patch: Pick<MailCardSnapshot, 'align' | 'width'>
) {
  const tree = parseKnowledge(source);
  if (tree.children.length !== 1) throw new Error('郵件來源已變更');
  const node = tree.children[0] as any;
  const current = readMailCard(node);
  if (!current) throw new Error('郵件來源無效');
  validateMailCard({ ...current, ...patch });
  const changes: { start: number; end: number; value: string }[] = [];
  const added: string[] = [];
  for (const key of ['align', 'width']) {
    const value = patch[key as keyof typeof patch];
    if (value === undefined) continue;
    const attribute = node.attributes.find((item: any) => item.name === key);
    const text = `${key}="${value}"`;
    if (attribute)
      changes.push({
        start: attribute.position.start.offset,
        end: attribute.position.end.offset,
        value: text,
      });
    else added.push(text);
  }
  if (added.length) {
    const at = node.position.start.offset + '<MailCard'.length;
    changes.push({ start: at, end: at, value: ` ${added.join(' ')}` });
  }
  let next = source;
  for (const change of changes.sort((a, b) => b.start - a.start))
    next = next.slice(0, change.start) + change.value + next.slice(change.end);
  const post = readMailCard(parseKnowledge(next).children[0]);
  if (!post) throw new Error('郵件來源無效');
  return { source: next, mail: post };
}

export function readMailCard(node: any): MailCardSnapshot | undefined {
  if (node.type !== 'mdxJsxFlowElement' || node.name !== 'MailCard') return;
  const props: Record<string, string> = {};
  for (const attribute of node.attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      ![
        'from',
        'subject',
        'date',
        'sourceUrl',
        'lang',
        'translation',
        'align',
        'width',
      ].includes(attribute.name) ||
      typeof attribute.value !== 'string'
    )
      throw new Error('Preserve dynamic mail props');
    props[attribute.name] = attribute.value;
  }
  let text = '';
  const append = (child: any) => {
    if (child.type === 'text' || child.type === 'inlineCode')
      text += child.value;
    else if (child.type === 'break') text += '\n';
    else if (['paragraph', 'strong', 'emphasis', 'link'].includes(child.type)) {
      child.children.forEach(append);
    } else throw new Error('Preserve complex mail body');
  };
  node.children.forEach((child: any, index: number) => {
    if (index) text += '\n\n';
    append(child);
  });
  return validateMailCard({
    from: props.from ?? '',
    subject: props.subject,
    date: props.date,
    sourceUrl: props.sourceUrl,
    lang: props.lang,
    translation: props.translation,
    text,
    align: props.align,
    width: props.width,
  });
}
