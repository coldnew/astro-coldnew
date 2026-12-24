import buildInfo from 'virtual:notes-build-info';
import { useEffect, useState } from 'react';
import changelog from '../../../CHANGELOG.md?raw';
import { changelogSections, inlineRuns } from '../../lib/changelog-sections';

const GROUP_TITLES: Record<string, string> = { '': '變更' };

function Item({ text }: { text: string }) {
  return (
    <li>
      {inlineRuns(text).map((run, index) =>
        run.kind === 'code' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: runs are static text
          <code key={index}>{run.text}</code>
        ) : run.kind === 'strong' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: runs are static text
          <strong key={index}>{run.text}</strong>
        ) : (
          run.text
        )
      )}
    </li>
  );
}

/**
 * 設定 › 關於: which notes app build this is, and each version's notes from
 * CHANGELOG.md. Both are built into the app, so they read offline too; a
 * development build says so and never shows as a release.
 */
type ServerVersion = {
  commit: string | null;
  dirty?: boolean;
  startedAt?: string;
  previous?: string | null;
  changes: { commit: string; subject: string }[];
  complete: boolean;
  reason: string;
  setup?: {
    workspace: string;
    publications: string;
    settingsFile: string;
    listen: string;
    alsoHttp: string | null;
    allowFrom: string | null;
  };
};

/** SET05: where this server reads and listens; read-only. */
function ServerSetup({
  setup,
}: {
  setup: NonNullable<ServerVersion['setup']>;
}) {
  const rows: [string, string | null][] = [
    ['工作區', setup.workspace],
    ['公開快照', setup.publications],
    ['伺服器設定檔', setup.settingsFile],
    ['監聽位址', setup.listen],
    ['另開 HTTP', setup.alsoHttp],
    ['允許來源', setup.allowFrom ?? '不限制'],
  ];
  return (
    <section aria-label="伺服器設定">
      <dl className="notes-about-build">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} style={{ display: 'contents' }}>
              <dt>{label}</dt>
              <dd>
                <code>{value}</code>
              </dd>
            </div>
          ))}
      </dl>
      <p className="notes-about-note">
        路徑、埠與允許來源由啟動參數決定，重啟伺服器後才會改變；AI、行情等設定儲存後立即生效；網站內容在下次建置部署後更新。
      </p>
    </section>
  );
}

/** SRV01: the code the notes server runs and what changed since last time. */
function ServerVersionInfo() {
  const [version, setVersion] = useState<ServerVersion | null>();
  useEffect(() => {
    let live = true;
    fetch('/api/workspace/server-version', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => live && setVersion(data))
      .catch(() => live && setVersion(null));
    return () => {
      live = false;
    };
  }, []);
  if (version === undefined) return null;
  if (!version) return <p className="notes-about-note">無法連到伺服器。</p>;
  const started = version.startedAt ? new Date(version.startedAt) : null;
  return (
    <section aria-label="伺服器版本">
      <dl className="notes-about-build">
        <dt>伺服器程式</dt>
        <dd>
          <code>{version.commit?.slice(0, 12) ?? '不明'}</code>
          {version.dirty && (
            <span className="notes-about-note">（含尚未提交的修改）</span>
          )}
        </dd>
        <dt>伺服器啟動</dt>
        <dd>
          {started && !Number.isNaN(started.getTime())
            ? started.toLocaleString('zh-TW', { hour12: false })
            : '不明'}
        </dd>
      </dl>
      {version.reason && <p className="notes-about-note">{version.reason}</p>}
      {version.setup && <ServerSetup setup={version.setup} />}
      {version.previous && (
        <details>
          <summary>
            自上一版 <code>{version.previous.slice(0, 7)}</code>{' '}
            以來的程式變更（
            {version.changes.length}
            {version.complete ? '' : '，可能不完整'}）
          </summary>
          <ul>
            {version.changes.map((change) => (
              <li key={change.commit}>
                <code>{change.commit}</code> {change.subject}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export default function AboutSettings() {
  const release = buildInfo.channel === 'release';
  const sections = changelogSections(changelog);
  const current = `v${buildInfo.sourceVersion}`;
  const built = new Date(buildInfo.builtAt);
  return (
    <div className="notes-about">
      <dl className="notes-about-build">
        <dt>版本</dt>
        <dd>
          {release ? (
            <>
              正式版 <strong>{buildInfo.tag}</strong>
            </>
          ) : (
            <>
              開發版 <strong>{buildInfo.version}</strong>
              <span className="notes-about-note">
                {buildInfo.dirty
                  ? '（含尚未提交的修改，不是正式版）'
                  : `（${current} 之後的開發版本，不是正式版）`}
              </span>
            </>
          )}
        </dd>
        <dt>來源</dt>
        <dd>
          <code>{buildInfo.commit?.slice(0, 12) ?? '不明'}</code>
        </dd>
        <dt>建置時間</dt>
        <dd>
          {Number.isNaN(built.getTime())
            ? '不明'
            : built.toLocaleString('zh-TW', { hour12: false })}
        </dd>
      </dl>
      <ServerVersionInfo />
      <h2>更新紀錄</h2>
      {sections.map((section) => {
        const unreleased = section.version === 'Unreleased';
        // Release builds hide what comes after them.
        if (unreleased && release) return null;
        const open = section.version === current || (unreleased && !release);
        return (
          <details
            key={section.version}
            className="notes-about-version"
            open={open}
          >
            <summary>
              {unreleased ? '尚未發布' : section.version}
              {section.date && <span> · {section.date}</span>}
              {section.version === current && release && (
                <span className="notes-about-current">目前版本</span>
              )}
            </summary>
            {section.groups.length ? (
              section.groups.map((group) => (
                <section key={group.title}>
                  <h3>{GROUP_TITLES[group.title] ?? group.title}</h3>
                  <ul>
                    {group.items.map((item) => (
                      <Item key={item} text={item} />
                    ))}
                  </ul>
                </section>
              ))
            ) : (
              <p>沒有條目。</p>
            )}
          </details>
        );
      })}
    </div>
  );
}
