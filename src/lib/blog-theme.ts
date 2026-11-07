export type BlogTheme = 'system' | 'light' | 'dark';
export const BLOG_THEME_KEY = 'blog-theme';
export function readBlogTheme(value: string | null): BlogTheme {
  return value === 'light' || value === 'dark' ? value : 'system';
}
export function applyBlogTheme(preference: BlogTheme) {
  const dark =
    preference === 'dark' ||
    (preference === 'system' &&
      matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.classList.toggle('light', !dark);
  root.dataset.blogTheme = preference;
  root.style.colorScheme = dark ? 'dark' : 'light';
}
// Runs before styles paint; storage failure still respects the system setting.
export const BLOG_THEME_BOOT = `(()=>{let p='system';try{p=localStorage.getItem('${BLOG_THEME_KEY}')||p}catch{}const d=p==='dark'||(p!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);const r=document.documentElement;r.classList.toggle('dark',d);r.classList.toggle('light',!d);r.dataset.blogTheme=p;r.style.colorScheme=d?'dark':'light'})()`;
