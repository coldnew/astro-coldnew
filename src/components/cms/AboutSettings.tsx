import buildInfo from 'virtual:notes-build-info';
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
