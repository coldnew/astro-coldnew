import { useEffect, useState } from 'react';
import {
  applyBlogTheme,
  BLOG_THEME_KEY,
  type BlogTheme,
  readBlogTheme,
} from '../lib/blog-theme';
export function BlogThemeSelect() {
  const [preference, setPreference] = useState<BlogTheme>('system');
  useEffect(() => {
    const initial = readBlogTheme(
      document.documentElement.dataset.blogTheme ?? null
    );
    setPreference(initial);
    applyBlogTheme(initial);
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = () => {
      if (document.documentElement.dataset.blogTheme === 'system')
        applyBlogTheme('system');
    };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return (
    <label className="blog-theme-select">
      <span>外觀</span>
      <select
        aria-label="網站外觀"
        value={preference}
        onChange={(event) => {
          const next = readBlogTheme(event.target.value);
          setPreference(next);
          applyBlogTheme(next);
          try {
            localStorage.setItem(BLOG_THEME_KEY, next);
          } catch {}
        }}
      >
        <option value="system">跟隨系統</option>
        <option value="light">淺色</option>
        <option value="dark">深色</option>
      </select>
    </label>
  );
}
