import { Children, isValidElement, useId } from 'react';
import {
  ExternalCard,
  ExternalCardBody,
  ExternalCardFooter,
} from './ExternalCard';

/** As X words it: 西班牙語, 英語, 日語; Chinese posts are Simplified. */
function languageName(lang: string | undefined) {
  if (!lang) return '其他語言';
  if (lang === 'zh' || lang.startsWith('zh-')) return '簡體中文';
  try {
    const name =
      new Intl.DisplayNames(['zh-TW'], { type: 'language' }).of(lang) || lang;
    return name.replace(/文$/, '語');
  } catch {
    return lang;
  }
}

function TranslatedBody({
  lang,
  translation,
  original,
}: {
  lang?: string;
  translation: string;
  original: React.ReactNode;
}) {
  const id = useId();
  const from = languageName(lang);
  return (
    <div className="x-post-card-translated">
      <input
        id={id}
        type="checkbox"
        className="x-post-card-original-toggle"
        aria-label="顯示原文"
      />
      <p className="x-post-card-translation-note">
        <span className="x-post-card-translation-from">{`譯自${from}`}</span>
        <label htmlFor={id}>
          <span className="x-post-card-show-original">顯示原文</span>
          <span className="x-post-card-show-translation">顯示翻譯</span>
        </label>
      </p>
      <div className="x-post-card-translation" lang="zh-Hant-TW">
        <pre style={mailTextStyle}>{translation}</pre>
      </div>
      <div className="x-post-card-original" lang={lang}>
        {original}
      </div>
    </div>
  );
}

// HTML compression preserves whitespace in <pre>, including blank lines.
const mailTextStyle = {
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  fontFamily: 'inherit',
  fontSize: 'inherit',
  lineHeight: 'inherit',
  margin: 0,
} as const;

export function MailCard({
  from,
  subject,
  date,
  text,
  children,
  lang,
  translation,
  align = 'left',
  width = 'compact',
}: {
  from: string;
  subject?: string;
  date?: string;
  text?: string;
  children?: React.ReactNode;
  lang?: string;
  translation?: string;
  align?: string;
  width?: string;
}) {
  // MDX wraps blank-line-separated text in paragraphs; restore those gaps so
  // the published letter has the same line breaks as Yoopta's raw text.
  const original =
    text ??
    Children.toArray(children).flatMap((child, index) => [
      ...(index ? ['\n\n'] : []),
      isValidElement<{ children?: React.ReactNode }>(child) &&
      child.type === 'p'
        ? child.props.children
        : child,
    ]);
  return (
    <ExternalCard
      className="mail-card not-prose"
      align={align}
      width={width}
      aria-label={`電子郵件：${from}`}
    >
      <header className="mail-card-header">
        <span className="mail-card-avatar" aria-hidden="true">
          {Array.from(from)[0]}
        </span>
        <div className="mail-card-identity">
          <strong>{from}</strong>
          {subject && <span className="mail-card-subject">{subject}</span>}
        </div>
        <span className="mail-card-mark" aria-hidden="true">
          ✉
        </span>
      </header>
      <ExternalCardBody className="mail-card-body">
        {translation?.trim() ? (
          <TranslatedBody
            lang={lang}
            translation={translation}
            original={<pre style={mailTextStyle}>{original}</pre>}
          />
        ) : (
          <pre style={mailTextStyle}>{original}</pre>
        )}
      </ExternalCardBody>
      {date && (
        <ExternalCardFooter className="mail-card-footer">
          <time>{date}</time>
        </ExternalCardFooter>
      )}
    </ExternalCard>
  );
}
