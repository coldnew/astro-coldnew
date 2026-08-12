import Blockquote from '@yoopta/blockquote';
import CodePlugins from '@yoopta/code';
import Divider from '@yoopta/divider';
import YooptaEditor, {
  createYooptaEditor,
  type YooptaContentValue,
} from '@yoopta/editor';
import { markdown as yooptaMarkdown } from '@yoopta/exports';
import Headings from '@yoopta/headings';
import { BulletedList, NumberedList, TodoList } from '@yoopta/lists';
import { Bold, CodeMark, Highlight, Italic, Strike } from '@yoopta/marks';
import Paragraph from '@yoopta/paragraph';
import Table from '@yoopta/table';
import { applyTheme } from '@yoopta/themes-shadcn';
import '@yoopta/themes-shadcn/variables.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type PostSummary = {
  path: string;
  id: string;
  title: string;
  description: string;
  date: string | null;
  updatedDate: string | null;
  published: boolean;
  tags: string[] | string;
  category: string[] | string;
  modifiedAt: string;
  previewUrl: string;
};

type PostDetail = {
  path: string;
  id: string;
  frontmatter: Record<string, unknown>;
  markdown: string;
  previewUrl: string;
};

type FormState = {
  title: string;
  description: string;
  date: string;
  updatedDate: string;
  tags: string;
  category: string;
  published: boolean;
  slug: string;
};

const EMPTY_FORM: FormState = {
  title: '',
  description: '',
  date: new Date().toISOString().slice(0, 10),
  updatedDate: '',
  tags: '',
  category: '',
  published: true,
  slug: '',
};

const PLUGINS = applyTheme([
  Paragraph,
  Headings.HeadingOne,
  Headings.HeadingTwo,
  Headings.HeadingThree,
  BulletedList,
  NumberedList,
  TodoList,
  Blockquote,
  CodePlugins.Code,
  Divider,
  Table,
]);

const MARKS = [Bold, Italic, Strike, CodeMark, Highlight];

function joinList(value: unknown) {
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return typeof value === 'string' ? value : '';
}

function formatDateInput(value: unknown) {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return '';
}

function splitList(value: string) {
  return value
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function getFormState(post: PostDetail): FormState {
  const data = post.frontmatter;
  return {
    title: typeof data.title === 'string' ? data.title : '',
    description: typeof data.description === 'string' ? data.description : '',
    date: formatDateInput(data.date),
    updatedDate: formatDateInput(data.updatedDate ?? data.updated),
    tags: joinList(data.tags),
    category: joinList(data.category),
    published: data.published !== false,
    slug: post.path.replace(/\.(md|mdx)$/i, ''),
  };
}

function buildFrontmatter(form: FormState) {
  const data: Record<string, unknown> = {
    title: form.title.trim(),
    description: form.description.trim(),
    date: form.date,
    published: form.published,
  };

  if (form.updatedDate) data.updatedDate = form.updatedDate;

  const tags = splitList(form.tags);
  if (tags.length > 0) data.tags = tags;

  const category = splitList(form.category);
  if (category.length === 1) data.category = category[0];
  if (category.length > 1) data.category = category;

  return data;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error ?? 'CMS request failed');
  }

  return payload as T;
}

export function CmsApp() {
  const editor = useMemo(
    () => createYooptaEditor({ plugins: PLUGINS, marks: MARKS }),
    []
  );
  const syncingEditor = useRef(false);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [markdown, setMarkdown] = useState('');
  const [mode, setMode] = useState<'visual' | 'markdown'>('visual');
  const [status, setStatus] = useState('Loading posts...');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  const loadPosts = useCallback(async () => {
    const payload = await fetchJson<{ posts: PostSummary[] }>('/api/cms/posts');
    setPosts(payload.posts);
  }, []);

  useEffect(() => {
    loadPosts()
      .then(() => setStatus('Ready'))
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
        setStatus('Failed');
      });
  }, [loadPosts]);

  const loadIntoEditor = (body: string) => {
    try {
      syncingEditor.current = true;
      const value = yooptaMarkdown.deserialize(editor, body);
      editor.setEditorValue(value);
      setStatus('Loaded into Yoopta');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('Markdown kept in raw mode');
    } finally {
      syncingEditor.current = false;
    }
  };

  const selectPost = async (path: string) => {
    setError('');
    setStatus('Loading post...');
    const payload = await fetchJson<{ post: PostDetail }>(
      `/api/cms/post?path=${encodeURIComponent(path)}`
    );

    const post = payload.post;
    setSelectedPath(post.path);
    setForm(getFormState(post));
    setMarkdown(post.markdown);
    setPreviewUrl(post.previewUrl);
    setDirty(false);
    loadIntoEditor(post.markdown);
    setStatus(`Loaded ${post.path}`);
  };

  const newPost = () => {
    const title = 'New Post';
    const nextForm = {
      ...EMPTY_FORM,
      title,
      slug: slugify(title),
    };
    setSelectedPath('');
    setForm(nextForm);
    setMarkdown('Start writing here.\n');
    setPreviewUrl('');
    setDirty(true);
    loadIntoEditor('Start writing here.\n');
    setStatus('New draft');
  };

  const savePost = async () => {
    setError('');
    setStatus('Saving...');

    const path = selectedPath || `${slugify(form.slug || form.title)}.mdx`;
    const payload = await fetchJson<{ post: PostDetail }>('/api/cms/post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path,
        slug: form.slug,
        frontmatter: buildFrontmatter(form),
        markdown,
      }),
    });

    setSelectedPath(payload.post.path);
    setForm(getFormState(payload.post));
    setMarkdown(payload.post.markdown);
    setPreviewUrl(payload.post.previewUrl);
    setDirty(false);
    await loadPosts();
    setStatus(`Saved ${payload.post.path}`);
  };

  const updateForm = <K extends keyof FormState>(
    key: K,
    value: FormState[K]
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
    setDirty(true);
  };

  const onEditorChange = (value: YooptaContentValue) => {
    if (syncingEditor.current) return;

    try {
      setMarkdown(yooptaMarkdown.serialize(editor, value));
      setDirty(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="cms-shell">
      <aside className="cms-sidebar">
        <div className="cms-sidebar-header">
          <div>
            <h1>CMS</h1>
            <p>src/content/blog</p>
          </div>
          <button type="button" onClick={newPost}>
            New
          </button>
        </div>
        <div className="cms-post-list">
          {posts.map((post) => (
            <button
              key={post.path}
              type="button"
              className={post.path === selectedPath ? 'active' : ''}
              onClick={() => selectPost(post.path)}
            >
              <span>{post.title}</span>
              <small>{post.path}</small>
            </button>
          ))}
        </div>
      </aside>

      <main className="cms-main">
        <header className="cms-toolbar">
          <div>
            <strong>{form.title || 'Untitled'}</strong>
            <span>{dirty ? 'Unsaved changes' : status}</span>
          </div>
          <div className="cms-toolbar-actions">
            {previewUrl && (
              <a href={previewUrl} target="_blank" rel="noreferrer">
                Preview
              </a>
            )}
            <button
              type="button"
              onClick={() => loadIntoEditor(markdown)}
              disabled={mode !== 'markdown'}
            >
              Load Markdown
            </button>
            <button type="button" onClick={savePost}>
              Save
            </button>
          </div>
        </header>

        {error && <div className="cms-error">{error}</div>}

        <section className="cms-form">
          <label>
            <span>Title</span>
            <input
              value={form.title}
              onChange={(event) => {
                updateForm('title', event.target.value);
                if (!selectedPath) {
                  updateForm('slug', slugify(event.target.value));
                }
              }}
            />
          </label>
          <label>
            <span>Slug</span>
            <input
              value={form.slug}
              onChange={(event) => updateForm('slug', event.target.value)}
              disabled={Boolean(selectedPath)}
            />
          </label>
          <label className="wide">
            <span>Description</span>
            <input
              value={form.description}
              onChange={(event) =>
                updateForm('description', event.target.value)
              }
            />
          </label>
          <label>
            <span>Date</span>
            <input
              type="date"
              value={form.date}
              onChange={(event) => updateForm('date', event.target.value)}
            />
          </label>
          <label>
            <span>Updated</span>
            <input
              type="date"
              value={form.updatedDate}
              onChange={(event) =>
                updateForm('updatedDate', event.target.value)
              }
            />
          </label>
          <label>
            <span>Category</span>
            <input
              value={form.category}
              onChange={(event) => updateForm('category', event.target.value)}
            />
          </label>
          <label>
            <span>Tags</span>
            <input
              value={form.tags}
              onChange={(event) => updateForm('tags', event.target.value)}
            />
          </label>
          <label className="cms-checkbox">
            <input
              type="checkbox"
              checked={form.published}
              onChange={(event) =>
                updateForm('published', event.target.checked)
              }
            />
            <span>Published</span>
          </label>
        </section>

        <section className="cms-editor-panel">
          <div className="cms-tabs">
            <button
              type="button"
              className={mode === 'visual' ? 'active' : ''}
              onClick={() => setMode('visual')}
            >
              Yoopta
            </button>
            <button
              type="button"
              className={mode === 'markdown' ? 'active' : ''}
              onClick={() => setMode('markdown')}
            >
              OpenKnowledge Markdown
            </button>
          </div>

          <div
            className={mode === 'visual' ? 'cms-editor visible' : 'cms-editor'}
          >
            <YooptaEditor
              editor={editor}
              autoFocus
              placeholder="Type / for blocks"
              onChange={onEditorChange}
              style={{ width: '100%', minHeight: 520 }}
            />
          </div>

          <div
            className={
              mode === 'markdown' ? 'cms-markdown visible' : 'cms-markdown'
            }
          >
            <textarea
              value={markdown}
              spellCheck={false}
              onChange={(event) => {
                setMarkdown(event.target.value);
                setDirty(true);
              }}
            />
            <div className="cms-ok-help">
              <strong>OpenKnowledge syntax</strong>
              <span>Callout: {`> [!NOTE]`}</span>
              <span>
                Accordion: {`<details><summary>Title</summary>...</details>`}
              </span>
              <span>
                Mermaid: fenced <code>{'```mermaid'}</code>
              </span>
              <span>
                HTML preview: fenced <code>{'```html preview'}</code>
              </span>
              <span>Tabs: {`<Tabs><Tab label="...">...</Tab></Tabs>`}</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
