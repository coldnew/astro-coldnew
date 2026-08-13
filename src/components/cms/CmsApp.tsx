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
import {
  type ClipboardEvent,
  type DragEvent,
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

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

type UploadedImage = {
  fileName: string;
  url: string;
  path: string;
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

type Mode = 'visual' | 'markdown';
type MarkdownView = 'write' | 'split' | 'preview';
type FilterMode = 'all' | 'published' | 'drafts';
type SortMode = 'updated' | 'date' | 'title';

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

const OK_SNIPPETS = [
  {
    label: 'Note',
    value: '> [!NOTE]\n> Write the note here.\n',
  },
  {
    label: 'Warning',
    value: '> [!WARNING]\n> Describe the risk here.\n',
  },
  {
    label: 'Details',
    value:
      '<details>\n<summary>Title</summary>\n\nHidden content.\n\n</details>\n',
  },
  {
    label: 'Mermaid',
    value: '```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```\n',
  },
  {
    label: 'HTML',
    value: '```html preview\n<div>Interactive preview</div>\n```\n',
  },
  {
    label: 'Tabs',
    value:
      '<Tabs>\n<Tab label="One">\n\nFirst tab.\n\n</Tab>\n<Tab label="Two">\n\nSecond tab.\n\n</Tab>\n</Tabs>\n',
  },
];

const UNSUPPORTED_SYNTAX_PATTERNS = [
  { label: 'MDX JSX', pattern: /^<\/?[A-Z][\w.:-]*(\s|>|$)/m },
  {
    label: 'HTML blocks',
    pattern:
      /^<\/?(details|summary|div|section|aside|figure|iframe|script|style)\b/im,
  },
  { label: 'HTML comments', pattern: /<!--[\s\S]*?-->/ },
  { label: 'MDX comments', pattern: /\{\/\*[\s\S]*?\*\/\}/ },
  { label: 'OpenKnowledge callouts', pattern: /^>\s*\[![A-Z]+\]/m },
  { label: 'Mermaid blocks', pattern: /^```mermaid\b/m },
  { label: 'HTML preview blocks', pattern: /^```html\s+preview\b/m },
  { label: 'Wiki embeds', pattern: /!\[\[[^\]]+]]/ },
  { label: 'Math blocks', pattern: /^\$\$[\s\S]*?\$\$/m },
  { label: 'Highlights', pattern: /==[^=\n]+==/ },
];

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

function listValues(value: string[] | string) {
  if (Array.isArray(value)) return value;
  return value ? splitList(value) : [];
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

function formatDisplayDate(value: string | null) {
  return value ? value.slice(0, 10) : 'No date';
}

function getPostTime(post: PostSummary, field: 'date' | 'updated') {
  const value = field === 'updated' ? post.updatedDate || post.date : post.date;
  return value ? new Date(value).getTime() : 0;
}

function getMarkdownStats(markdown: string) {
  const words = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const headings = [...markdown.matchAll(/^#{1,6}\s+/gm)].length;
  const codeBlocks = [...markdown.matchAll(/^```/gm)].length / 2;
  const images = [...markdown.matchAll(/!\[[^\]]*]\(/g)].length;

  return {
    words: words.length,
    chars: markdown.length,
    headings,
    codeBlocks: Math.floor(codeBlocks),
    images,
    minutes: Math.max(1, Math.ceil(words.length / 260)),
  };
}

function getUnsupportedSyntax(markdown: string) {
  return UNSUPPORTED_SYNTAX_PATTERNS.filter((item) =>
    item.pattern.test(markdown)
  ).map((item) => item.label);
}

function isExternalUrl(value: string) {
  return /^(https?:|data:|mailto:|tel:|#|\/)/.test(value);
}

function joinUrl(...parts: string[]) {
  return parts
    .filter(Boolean)
    .join('/')
    .replace(/\/{2,}/g, '/');
}

function getAssetPreviewBase(postPath: string, form: FormState) {
  const fallbackSlug = slugify(form.slug || form.title);
  const sourcePath = postPath || (fallbackSlug ? `${fallbackSlug}.mdx` : '');
  if (!sourcePath) return '/blog/';

  const parts = sourcePath.split('/');
  const fileName = parts.pop() ?? '';
  const postDir = parts.join('/');
  const postBase = fileName.replace(/\.(md|mdx)$/i, '');

  if (postBase === 'index') {
    return joinUrl('/blog', postDir, '/');
  }

  return joinUrl('/blog', postDir, '/');
}

function getPreviewImageUrl(url: string, assetBase: string) {
  if (isExternalUrl(url)) return url;
  return joinUrl(assetBase, url);
}

function renderInline(text: string) {
  const parts = text.split(/(`[^`]+`|==[^=]+==|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    const key = `${index}-${part}`;
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('==') && part.endsWith('==')) {
      return <mark key={key}>{part.slice(2, -2)}</mark>;
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function renderMarkdownPreview(markdown: string, assetBase: string) {
  const blocks: ReactNode[] = [];
  const lines = markdown.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = line.match(/^```(\S+)?\s*(.*)$/);
    if (fence) {
      const lang = [fence[1], fence[2]].filter(Boolean).join(' ');
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <figure className="cms-preview-code" key={blocks.length}>
          {lang && <figcaption>{lang}</figcaption>}
          <pre>
            <code>{code.join('\n')}</code>
          </pre>
        </figure>
      );
      continue;
    }

    const image = line.match(/^!\[([^\]]*)]\(([^)]+)\)$/);
    if (image) {
      blocks.push(
        <figure className="cms-preview-image" key={blocks.length}>
          <img
            src={getPreviewImageUrl(image[2], assetBase)}
            alt={image[1]}
            loading="lazy"
          />
          {image[1] && <figcaption>{image[1]}</figcaption>}
        </figure>
      );
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = Math.min(heading[1].length, 3);
      const Tag = `h${level}` as 'h1' | 'h2' | 'h3';
      blocks.push(<Tag key={blocks.length}>{renderInline(heading[2])}</Tag>);
      i += 1;
      continue;
    }

    const callout = line.match(/^>\s*\[!(\w+)]\s*(.*)$/);
    if (callout) {
      const content: string[] = [callout[2]].filter(Boolean);
      i += 1;
      while (i < lines.length && lines[i].startsWith('>')) {
        content.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <aside className="cms-preview-callout" key={blocks.length}>
          <strong>{callout[1]}</strong>
          <p>{renderInline(content.join(' '))}</p>
        </aside>
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={blocks.length}>
          {items.map((item) => (
            <li key={item}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    const paragraph: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith('#') &&
      !lines[i].startsWith('```') &&
      !lines[i].startsWith('>') &&
      !/^[-*]\s+/.test(lines[i])
    ) {
      paragraph.push(lines[i]);
      i += 1;
    }
    blocks.push(<p key={blocks.length}>{renderInline(paragraph.join(' '))}</p>);
  }

  return blocks;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error ?? 'CMS request failed');
  }

  return payload as T;
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      const result = String(reader.result ?? '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    });
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

function getImageAlt(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

export function CmsApp() {
  const editor = useMemo(
    () => createYooptaEditor({ plugins: PLUGINS, marks: MARKS }),
    []
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const syncingEditor = useRef(false);
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [markdown, setMarkdown] = useState('');
  const [yooptaDraft, setYooptaDraft] = useState('');
  const [mode, setMode] = useState<Mode>('markdown');
  const [markdownView, setMarkdownView] = useState<MarkdownView>('split');
  const [status, setStatus] = useState('Loading posts...');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [draggingImage, setDraggingImage] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [sort, setSort] = useState<SortMode>('updated');

  const selectedPost = posts.find((post) => post.path === selectedPath);
  const stats = useMemo(() => getMarkdownStats(markdown), [markdown]);
  const unsupportedSyntax = useMemo(
    () => getUnsupportedSyntax(markdown),
    [markdown]
  );
  const hasFullSyntax = unsupportedSyntax.length > 0;
  const assetPreviewBase = useMemo(
    () => getAssetPreviewBase(selectedPath, form),
    [form, selectedPath]
  );
  const canSave =
    dirty && Boolean(selectedPath || slugify(form.slug || form.title));
  const allTags = useMemo(
    () =>
      [...new Set(posts.flatMap((post) => listValues(post.tags)))].sort(
        (a, b) => a.localeCompare(b)
      ),
    [posts]
  );
  const allCategories = useMemo(
    () =>
      [...new Set(posts.flatMap((post) => listValues(post.category)))].sort(
        (a, b) => a.localeCompare(b)
      ),
    [posts]
  );
  const filteredPosts = useMemo(() => {
    const search = query.trim().toLowerCase();
    return posts
      .filter((post) => {
        if (filter === 'published' && !post.published) return false;
        if (filter === 'drafts' && post.published) return false;
        if (!search) return true;
        return [
          post.title,
          post.path,
          post.description,
          ...listValues(post.tags),
          ...listValues(post.category),
        ]
          .join(' ')
          .toLowerCase()
          .includes(search);
      })
      .sort((a, b) => {
        if (sort === 'title') return a.title.localeCompare(b.title);
        if (sort === 'date')
          return getPostTime(b, 'date') - getPostTime(a, 'date');
        return getPostTime(b, 'updated') - getPostTime(a, 'updated');
      });
  }, [filter, posts, query, sort]);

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
      setYooptaDraft(body);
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
    setYooptaDraft(post.markdown);
    setPreviewUrl(post.previewUrl);
    setDirty(false);
    loadIntoEditor(post.markdown);
    setMode('markdown');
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
    setMarkdown('# New Post\n\nStart writing here.\n');
    setYooptaDraft('# New Post\n\nStart writing here.\n');
    setPreviewUrl('');
    setDirty(true);
    loadIntoEditor('# New Post\n\nStart writing here.\n');
    setMode('markdown');
    setStatus('New draft');
  };

  const savePost = async () => {
    if (!canSave) {
      setStatus(dirty ? 'Add a title or slug before saving' : 'No changes');
      return;
    }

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
    setYooptaDraft(payload.post.markdown);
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

  const updateMarkdown = (value: string) => {
    setMarkdown(value);
    setDirty(true);
  };

  const syncYooptaFromMarkdown = () => {
    loadIntoEditor(markdown);
    setMode('visual');
  };

  const applyYooptaDraft = () => {
    setMarkdown(yooptaDraft);
    setDirty(true);
    setMode('markdown');
    setStatus('Applied Yoopta draft to Markdown');
  };

  const insertAtCursor = (
    value: string,
    selectionStart = 0,
    selectionEnd = value.length
  ) => {
    const textarea = textareaRef.current;
    const prefix =
      markdown.endsWith('\n') || markdown.length === 0 ? '' : '\n\n';
    if (!textarea) {
      updateMarkdown(`${markdown}${prefix}${value}`);
      setMode('markdown');
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = `${markdown.slice(0, start)}${prefix}${value}${markdown.slice(end)}`;
    updateMarkdown(next);
    setMode('markdown');
    setMarkdownView((current) => (current === 'preview' ? 'split' : current));
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + prefix.length + selectionStart,
        start + prefix.length + selectionEnd
      );
    });
  };

  const insertSnippet = (value: string) => {
    insertAtCursor(value);
  };

  const insertImagesMarkdown = (images: UploadedImage[]) => {
    const markdownImages = images
      .map((image) => `![${getImageAlt(image.fileName)}](${image.url})`)
      .join('\n\n');
    const firstAlt = getImageAlt(images[0]?.fileName ?? '');
    insertAtCursor(`${markdownImages}\n`, 2, 2 + firstAlt.length);
  };

  const wrapSelection = (
    before: string,
    after: string,
    placeholder: string
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      const value = `${before}${placeholder}${after}`;
      insertAtCursor(value, before.length, before.length + placeholder.length);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = markdown.slice(start, end) || placeholder;
    const value = `${before}${selected}${after}`;
    const next = `${markdown.slice(0, start)}${value}${markdown.slice(end)}`;
    updateMarkdown(next);
    setMode('markdown');
    setMarkdownView((current) => (current === 'preview' ? 'split' : current));
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + selected.length
      );
    });
  };

  const insertHeading = () => {
    insertAtCursor('## Heading\n\n', 3, 10);
  };

  const insertLink = () => {
    wrapSelection('[', '](https://example.com)', 'link text');
  };

  const onEditorChange = (value: YooptaContentValue) => {
    if (syncingEditor.current) return;

    try {
      setYooptaDraft(yooptaMarkdown.serialize(editor, value));
      setStatus('Yoopta draft changed');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleShellKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      savePost();
    }
  };

  const uploadImage = async (file: File) => {
    const data = await fileToBase64(file);
    const payload = await fetchJson<{ image: UploadedImage }>(
      '/api/cms/upload',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postPath: selectedPath,
          slug: form.slug,
          title: form.title,
          fileName: file.name,
          mimeType: file.type,
          data,
        }),
      }
    );
    return payload.image;
  };

  const handleImageFiles = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (images.length === 0) return;

    setError('');
    setMode('markdown');
    setMarkdownView((current) => (current === 'preview' ? 'split' : current));
    setUploadingImages(images.length);
    setStatus(
      `Uploading ${images.length} image${images.length > 1 ? 's' : ''}...`
    );

    try {
      const uploaded: UploadedImage[] = [];
      for (const file of images) {
        const image = await uploadImage(file);
        uploaded.push(image);
      }
      insertImagesMarkdown(uploaded);
      setStatus(
        `Inserted ${images.length} image${images.length > 1 ? 's' : ''}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('Upload failed');
    } finally {
      setUploadingImages(0);
      setDraggingImage(false);
    }
  };

  const getImageFiles = (files: FileList | null) =>
    Array.from(files ?? []).filter((file) => file.type.startsWith('image/'));

  const handleEditorDragOver = (event: DragEvent<HTMLElement>) => {
    if (getImageFiles(event.dataTransfer.files).length === 0) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDraggingImage(true);
  };

  const handleEditorDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDraggingImage(false);
    }
  };

  const handleEditorDrop = (event: DragEvent<HTMLElement>) => {
    const images = getImageFiles(event.dataTransfer.files);
    if (images.length === 0) return;
    event.preventDefault();
    handleImageFiles(images);
  };

  const handleEditorPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const images = getImageFiles(event.clipboardData.files);
    if (images.length === 0) return;
    event.preventDefault();
    handleImageFiles(images);
  };

  return (
    <div className="cms-shell" onKeyDown={handleShellKeyDown}>
      <aside className="cms-sidebar">
        <div className="cms-sidebar-header">
          <div>
            <h1>CMS</h1>
            <p>{posts.length} posts in src/content/blog</p>
          </div>
          <button type="button" onClick={newPost}>
            New
          </button>
        </div>

        <div className="cms-sidebar-controls">
          <input
            aria-label="Search posts"
            placeholder="Search title, tag, path..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="cms-segmented">
            {(['all', 'published', 'drafts'] as FilterMode[]).map((item) => (
              <button
                key={item}
                type="button"
                className={filter === item ? 'active' : ''}
                onClick={() => setFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <select
            aria-label="Sort posts"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortMode)}
          >
            <option value="updated">Recently updated</option>
            <option value="date">Newest date</option>
            <option value="title">Title A-Z</option>
          </select>
        </div>

        <div className="cms-post-list">
          {filteredPosts.map((post) => (
            <button
              key={post.path}
              type="button"
              className={post.path === selectedPath ? 'active' : ''}
              onClick={() => selectPost(post.path)}
            >
              <span>{post.title}</span>
              <small>{post.path}</small>
              <em>
                {formatDisplayDate(post.date)} ·{' '}
                {post.published ? 'published' : 'draft'}
              </em>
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
              onClick={syncYooptaFromMarkdown}
              disabled={mode !== 'markdown'}
            >
              Open in Yoopta
            </button>
            <button type="button" onClick={savePost} disabled={!canSave}>
              Save
            </button>
          </div>
        </header>

        {error && <div className="cms-error">{error}</div>}

        {hasFullSyntax && (
          <div className="cms-warning">
            <strong>Full syntax protected</strong>
            <span>
              {unsupportedSyntax.join(', ')} detected. Yoopta is a basic draft
              editor and only changes Markdown when you apply it.
            </span>
          </div>
        )}

        <section className="cms-stats-bar" aria-label="Post stats">
          <strong>{form.published ? 'Published' : 'Draft'}</strong>
          <span>{stats.minutes} min</span>
          <span>{stats.words} words</span>
          <span>{stats.headings} headings</span>
          <span>{stats.codeBlocks} code blocks</span>
          <span className="cms-stats-file">
            {selectedPost?.path ?? 'New draft'}
          </span>
        </section>

        <details className="cms-metadata">
          <summary>Post metadata</summary>
          <section className="cms-form">
            <label className="wide">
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
            <label>
              <span>Date</span>
              <input
                type="date"
                value={form.date}
                onChange={(event) => updateForm('date', event.target.value)}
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
                list="cms-categories"
                value={form.category}
                onChange={(event) => updateForm('category', event.target.value)}
              />
            </label>
            <label>
              <span>Tags</span>
              <input
                list="cms-tags"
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
            <datalist id="cms-tags">
              {allTags.map((tag) => (
                <option key={tag} value={tag} />
              ))}
            </datalist>
            <datalist id="cms-categories">
              {allCategories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </section>
        </details>

        <section className="cms-editor-panel">
          <div className="cms-editor-header">
            <div className="cms-tabs">
              {(['markdown', 'visual'] as Mode[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={mode === item ? 'active' : ''}
                  onClick={() => setMode(item)}
                >
                  {item === 'visual'
                    ? 'Yoopta draft'
                    : 'OpenKnowledge Markdown'}
                </button>
              ))}
            </div>
            <div className="cms-editor-tools">
              {mode === 'markdown' && (
                <div
                  className="cms-view-toggle"
                  role="group"
                  aria-label="Markdown view"
                >
                  {(['write', 'split', 'preview'] as MarkdownView[]).map(
                    (item) => (
                      <button
                        key={item}
                        type="button"
                        className={markdownView === item ? 'active' : ''}
                        onClick={() => setMarkdownView(item)}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>
              )}
              <div className="cms-format-bar">
                <button
                  type="button"
                  onClick={() => wrapSelection('**', '**', 'bold text')}
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection('`', '`', 'code')}
                >
                  Code
                </button>
                <button type="button" onClick={insertHeading}>
                  H2
                </button>
                <button type="button" onClick={insertLink}>
                  Link
                </button>
              </div>
              <div className="cms-snippets">
                {OK_SNIPPETS.map((snippet) => (
                  <button
                    key={snippet.label}
                    type="button"
                    onClick={() => insertSnippet(snippet.value)}
                  >
                    {snippet.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === 'markdown' && (
            <div className="cms-editor-status">
              <span>{markdownView}</span>
              <span>{stats.chars} chars</span>
              <span>Cmd/Ctrl+S saves</span>
              {uploadingImages > 0 && <span>Uploading images...</span>}
              {hasFullSyntax && <strong>source protected</strong>}
            </div>
          )}

          <div
            className={mode === 'visual' ? 'cms-editor visible' : 'cms-editor'}
          >
            <div className="cms-yoopta-toolbar">
              <div>
                <strong>Yoopta draft</strong>
                <span>
                  Basic Markdown only. Unsupported OpenKnowledge/MDX syntax is
                  preserved in the Markdown source tab.
                </span>
              </div>
              <button type="button" onClick={applyYooptaDraft}>
                Apply to Markdown
              </button>
            </div>
            <YooptaEditor
              editor={editor}
              autoFocus
              placeholder="Type / for blocks"
              onChange={onEditorChange}
              style={{ width: '100%', minHeight: 560 }}
            />
          </div>

          <div
            className={
              mode === 'markdown' ? 'cms-markdown visible' : 'cms-markdown'
            }
            onDragOver={handleEditorDragOver}
            onDragLeave={handleEditorDragLeave}
            onDrop={handleEditorDrop}
          >
            {draggingImage && (
              <div className="cms-drop-overlay">
                Drop images to upload into this post
              </div>
            )}
            <div className={`cms-markdown-grid ${markdownView}`}>
              <textarea
                ref={textareaRef}
                value={markdown}
                spellCheck={false}
                onChange={(event) => updateMarkdown(event.target.value)}
                onPaste={handleEditorPaste}
              />
              <div className="cms-preview">
                {renderMarkdownPreview(markdown, assetPreviewBase)}
              </div>
            </div>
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
