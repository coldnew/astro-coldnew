import { X } from 'lucide-react';
import type { ComponentProps, Ref } from 'react';
import { declaresNotByAi } from '../../lib/authorship';
import type { getMarkdownStats, getTextStats } from '../../lib/markdown-stats';
import { summaryProvenance } from '../../lib/page-notes.mjs';
import { templateFeature } from '../../lib/template-scope';
import type { FormState } from './frontmatter-form';
import { MovePage } from './MovePage';
import { OfflinePageControl } from './OfflinePageControl';
import { PublicationPanel } from './PublicationPanel';
import type { PostSummary } from './post-values';
import { TemplateScope } from './TemplateScope';

type Props = {
  popoverRef: Ref<HTMLDivElement>;
  selectedPath: string;
  selectedPost: PostSummary | undefined;
  workspaces: ComponentProps<typeof MovePage>['workspaces'] &
    ComponentProps<typeof TemplateScope>['workspaces'];
  workspaceId: string;
  form: FormState;
  updateForm: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  allPosts: PostSummary[];
  posts: PostSummary[];
  allCategories: string[];
  stats: ReturnType<typeof getMarkdownStats>;
  selectedStats: ReturnType<typeof getTextStats> | null;
  markdown: string;
  revision: string | undefined;
  summaryState: string;
  syntaxError: string;
  saving: boolean;
  dirty: boolean;
  conflict: boolean;
  pageLocked: boolean;
  restoreBusy: boolean;
  canSave: boolean;
  publishingEnabled: boolean;
  onMove: (target: string) => void;
  onSaveAsTemplate: () => void;
  onOpenInsights: (tab: 'annotations' | 'summary') => void;
  onPublicationState: ComponentProps<
    typeof PublicationPanel
  >['onPublicationState'];
  onChanged: () => Promise<void>;
  onInsertPageLink: (page: PostSummary) => void;
  onExport: (pageId: string, format?: 'zip' | 'mdx') => void;
  onTrashOrRestore: () => void;
  onSave: () => void;
};

/** The 頁面設定 popover: move, offline, series, layout, stats, properties, publication, export. */
export function NotePageSettings({
  popoverRef,
  selectedPath,
  selectedPost,
  workspaces,
  workspaceId,
  form,
  updateForm,
  allPosts,
  posts,
  allCategories,
  stats,
  selectedStats,
  markdown,
  revision,
  summaryState,
  syntaxError,
  saving,
  dirty,
  conflict,
  pageLocked,
  restoreBusy,
  canSave,
  publishingEnabled,
  onMove,
  onSaveAsTemplate,
  onOpenInsights,
  onPublicationState,
  onChanged,
  onInsertPageLink,
  onExport,
  onTrashOrRestore,
  onSave,
}: Props) {
  return (
    <div
      ref={popoverRef}
      id="note-page-settings"
      popover="auto"
      role="dialog"
      className="cms-page-settings"
      aria-label="頁面設定"
    >
      <div className="cms-settings-heading">
        <strong>頁面設定</strong>
        <button
          type="button"
          aria-label="關閉頁面設定"
          popoverTarget="note-page-settings"
          popoverTargetAction="hide"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {/* Scrolls on its own: iOS leaves a scrolled top-layer popover unpainted (PWA-SHEET01). */}
      <div className="cms-page-settings-body">
        {selectedPath && (
          <MovePage
            workspaces={workspaces}
            current={workspaceId}
            disabled={saving || conflict || Boolean(selectedPost?.deletedAt)}
            onMove={onMove}
          />
        )}
        <OfflinePageControl
          key={selectedPost?.id}
          id={selectedPost?.id}
          revision={revision}
          disabled={
            dirty || saving || conflict || Boolean(selectedPost?.deletedAt)
          }
        />
        {publishingEnabled &&
          selectedPost &&
          // A chapter of a series is not offered to become one itself.
          !allPosts.find((page) => page.id === selectedPost.parentId)
            ?.frontmatter?.seriesSlug && (
            <fieldset
              className="cms-layout-settings"
              disabled={Boolean(selectedPost.deletedAt)}
            >
              <legend>系列</legend>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(form.seriesSlug)}
                  onChange={(event) =>
                    updateForm(
                      'seriesSlug',
                      event.target.checked
                        ? form.title
                            .trim()
                            .toLowerCase()
                            .replace(/[\s/]+/g, '-') || 'series'
                        : ''
                    )
                  }
                />
                這一頁是系列，子頁面是各篇文章
              </label>
              {form.seriesSlug ? (
                <label className="cms-series-slug">
                  <span>
                    系列代號（公開網站用，已發布的章節重新發布才會改）
                  </span>
                  <input
                    value={form.seriesSlug}
                    onChange={(event) =>
                      updateForm('seriesSlug', event.target.value)
                    }
                  />
                </label>
              ) : null}
            </fieldset>
          )}
        <fieldset
          className="cms-layout-settings"
          disabled={Boolean(selectedPost?.deletedAt)}
        >
          <legend>版面</legend>
          <label>
            <input
              type="checkbox"
              checked={Boolean(form.fullWidth)}
              onChange={(event) =>
                updateForm('fullWidth', event.target.checked)
              }
            />
            全寬
          </label>
          <label>
            <input
              type="checkbox"
              checked={Boolean(form.smallText)}
              onChange={(event) =>
                updateForm('smallText', event.target.checked)
              }
            />
            小字
          </label>
          <label>
            <input
              type="checkbox"
              checked={Boolean(form.template)}
              onChange={(event) => updateForm('template', event.target.checked)}
            />
            設為範本
          </label>
          {!form.template && selectedPath && (
            <button
              type="button"
              className="cms-save-as-template"
              disabled={saving || conflict}
              onClick={onSaveAsTemplate}
            >
              另存為範本
            </button>
          )}
          {form.template && (
            <label>
              <input
                type="checkbox"
                checked={Boolean(form.dailyTemplate)}
                onChange={(event) =>
                  updateForm('dailyTemplate', event.target.checked)
                }
              />
              用於每日筆記
            </label>
          )}
          {form.template && (
            <TemplateScope
              own={form.workspaceId}
              value={form.templateWorkspaces ?? []}
              workspaces={workspaces}
              feature={templateFeature(selectedPost?.frontmatter)}
              onChange={(next) => updateForm('templateWorkspaces', next)}
            />
          )}
          <label>
            <input
              type="checkbox"
              checked={Boolean(form.locked)}
              onChange={(event) => updateForm('locked', event.target.checked)}
            />
            鎖定頁面
          </label>
          <div className="cms-font-choice" role="radiogroup" aria-label="字型">
            {(
              [
                ['', '預設', 'Ag'],
                ['serif', '襯線', 'Ag'],
                ['mono', '等寬', 'Ag'],
              ] as const
            ).map(([value, label, sample]) => (
              <button
                key={value || 'default'}
                type="button"
                role="radio"
                aria-checked={(form.font ?? '') === value}
                className={value ? `note-font-${value}` : ''}
                onClick={() => updateForm('font', value)}
              >
                <span aria-hidden="true">{sample}</span>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <section className="cms-stats-bar" aria-label="Post stats">
          <strong>
            私人工作版本
            {selectedPost?.published ? ' · Blog 已有匯出版本' : ''}
          </strong>
          <span>約 {stats.minutes} 分鐘</span>
          <span>{stats.words} 字</span>
          <span>{stats.chars} 字元</span>
          {selectedStats && (
            <span role="status">
              選取 {selectedStats.words} 字・{selectedStats.chars} 字元
            </span>
          )}
          <span>{stats.headings} headings</span>
          <span>{stats.codeBlocks} code blocks</span>
          <span className="cms-stats-file">
            {selectedPost?.path ?? 'New draft'}
          </span>
        </section>

        <details className="cms-metadata">
          <summary>筆記屬性</summary>
          <fieldset
            className="cms-form cms-readonly-fields"
            disabled={Boolean(selectedPost?.deletedAt)}
          >
            <label className="wide">
              <span>標題</span>
              <input
                value={form.title}
                onChange={(event) => {
                  updateForm('title', event.target.value);
                }}
              />
            </label>
            <label>
              <span>父頁面</span>
              <select
                value={form.parentId}
                onChange={(event) => updateForm('parentId', event.target.value)}
              >
                <option value="">工作區根目錄</option>
                {posts
                  .filter(
                    (post) => post.path !== selectedPath && !post.deletedAt
                  )
                  .map((post) => (
                    <option key={post.id} value={post.id}>
                      {post.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span>排序（較小在前）</span>
              <input
                type="number"
                value={form.order}
                onChange={(event) =>
                  updateForm('order', Number(event.target.value))
                }
              />
            </label>
            <label className="wide">
              <span>筆記摘要</span>
              <input
                value={form.description}
                onChange={(event) =>
                  updateForm('description', event.target.value)
                }
              />
            </label>
            <datalist id="cms-categories">
              {allCategories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </fieldset>
        </details>

        <fieldset
          className="cms-authorship-settings"
          disabled={Boolean(pageLocked || conflict)}
          aria-describedby="note-authorship-help"
        >
          <legend>寫作宣告</legend>
          <label>
            <input
              type="checkbox"
              checked={declaresNotByAi(form.notByAi)}
              onChange={(event) =>
                // Declared is the default (no field); opting out writes false.
                updateForm('notByAi', event.target.checked ? null : false)
              }
            />
            本文符合 Not By AI 人工作品規則
          </label>
          <p id="note-authorship-help">
            預設所有文章皆為作者親自撰寫：至少 90% 內容由人創作，AI
            未決定核心意義或創作方向。若某篇不符合，取消勾選即可排除。
            儲存只更新私人筆記；重新發布後才更新公開版本的宣告。
            <a
              href="https://notbyai.fyi/not-by-ai-90-rule"
              target="_blank"
              rel="noreferrer"
            >
              閱讀 Not By AI 規則
            </a>
          </p>
          {form.notByAi != null && typeof form.notByAi !== 'boolean' && (
            <p role="status">
              此文件使用尚未支援的宣告格式，已保留原值，不視為已確認。
              勾選後才會改用目前的宣告格式。
            </p>
          )}
        </fieldset>

        <button type="button" onClick={() => onOpenInsights('annotations')}>
          開啟個人批注
        </button>
        <button type="button" onClick={() => onOpenInsights('summary')}>
          編輯對外摘要
        </button>
        {selectedPath && (publishingEnabled || selectedPost?.published) && (
          <PublicationPanel
            key={selectedPath}
            onPublicationState={onPublicationState}
            path={selectedPath}
            revision={revision || ''}
            title={form.title}
            description={form.description}
            tags={form.tags}
            markdown={markdown}
            annotations={form.annotations}
            notByAi={declaresNotByAi(form.notByAi)}
            annotationDisabled={Boolean(
              form.locked || conflict || syntaxError || selectedPost?.deletedAt
            )}
            onAnnotationsChange={(values) => updateForm('annotations', values)}
            summaryReviewRequired={
              summaryState !== 'empty' && summaryState !== 'current'
            }
            onReviewSummary={() =>
              updateForm(
                'aiSummarySource',
                summaryProvenance(markdown, form.aiSummary ?? '')
              )
            }
            onEditSummary={() => onOpenInsights('summary')}
            canPublish={publishingEnabled}
            blocked={
              dirty ||
              saving ||
              conflict ||
              Boolean(syntaxError) ||
              Boolean(selectedPost?.deletedAt)
            }
            onChanged={onChanged}
          />
        )}

        <details className="cms-metadata">
          <summary>頁面連結</summary>
          <div className="cms-form">
            <label>
              <span>插入頁面連結</span>
              <select
                aria-label="插入頁面連結"
                disabled={Boolean(selectedPost?.deletedAt)}
                value=""
                onChange={(event) => {
                  const page = allPosts.find(
                    (post) => post.id === event.target.value
                  );
                  if (page) onInsertPageLink(page);
                }}
              >
                <option value="">選擇頁面…</option>
                {allPosts
                  .filter((post) => !post.deletedAt)
                  .map((post) => (
                    <option key={post.id} value={post.id}>
                      {post.title}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </details>
        <div className="cms-settings-actions">
          {' '}
          {selectedPost && !selectedPost.deletedAt && (
            <>
              <button
                type="button"
                disabled={dirty || saving || conflict}
                onClick={() => void onExport(selectedPost.id, 'mdx')}
              >
                匯出 MDX
              </button>
              <button
                type="button"
                disabled={dirty || saving || conflict}
                onClick={() => void onExport(selectedPost.id)}
              >
                匯出頁面、子頁面與附件 Zip
              </button>
              <button
                type="button"
                disabled={dirty || saving || conflict}
                onClick={() =>
                  window.open(
                    `/preview?page=${encodeURIComponent(selectedPost.id)}`,
                    '_blank',
                    'noopener'
                  )
                }
              >
                列印／儲存 PDF
              </button>
            </>
          )}
          {selectedPath && (
            <button
              type="button"
              disabled={dirty || saving || restoreBusy}
              onClick={onTrashOrRestore}
            >
              {selectedPost?.deletedAt ? '還原為私人筆記' : '移至垃圾桶'}
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave || saving || conflict}
          >
            儲存
          </button>
        </div>
      </div>
    </div>
  );
}
