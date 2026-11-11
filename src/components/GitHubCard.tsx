import { BookMarked, GitFork, Scale, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { githubAvatar, githubRepository } from '../lib/github-card';
import { ExternalCard } from './ExternalCard';

export type GitHubCardProps = {
  url?: string;
  description?: string;
  stars?: string;
  forks?: string;
  language?: string;
  license?: string;
  avatar?: string;
  fetchedAt?: string;
  archived?: boolean;
  align?: string;
  width?: string;
  controls?: ReactNode;
};

const LANGUAGE_COLORS: Record<string, string> = {
  Astro: '#ff5a03',
  C: '#555555',
  'C#': '#178600',
  'C++': '#f34b7d',
  Clojure: '#db5855',
  CSS: '#663399',
  Dart: '#00B4AB',
  Elixir: '#6e4a7e',
  'Emacs Lisp': '#c065db',
  Go: '#00ADD8',
  Haskell: '#5e5086',
  HTML: '#e34c26',
  Java: '#b07219',
  JavaScript: '#f1e05a',
  Kotlin: '#A97BFF',
  Lua: '#000080',
  MDX: '#fcb32c',
  Nix: '#7e7eff',
  OCaml: '#ef7a08',
  PHP: '#4F5D95',
  Python: '#3572A5',
  Ruby: '#701516',
  Rust: '#dea584',
  Scala: '#c22d40',
  Shell: '#89e051',
  Swift: '#F05138',
  TypeScript: '#3178c6',
  'Vim Script': '#199f4b',
  Vue: '#41b883',
  Zig: '#ec915c',
};

const metric = (value?: string) =>
  value !== undefined &&
  /^\d+$/.test(value) &&
  Number.isSafeInteger(Number(value))
    ? new Intl.NumberFormat('en', {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(Number(value))
    : null;

/** Reader-side HTML only: every fact and image is an explicitly saved snapshot. */
export function GitHubCard({
  url = '',
  description,
  stars,
  forks,
  language,
  license,
  avatar,
  fetchedAt,
  archived,
  align = 'left',
  width = 'compact',
  controls,
}: GitHubCardProps) {
  let repo: ReturnType<typeof githubRepository>;
  try {
    repo = githubRepository(url);
  } catch {
    return <p>GitHub repository 網址無效</p>;
  }
  const picture = avatar ? githubAvatar(avatar) : undefined;
  const starCount = metric(stars),
    forkCount = metric(forks);
  const fetched =
    fetchedAt && Number.isFinite(Date.parse(fetchedAt))
      ? new Date(fetchedAt).toISOString().slice(0, 10)
      : '';
  const hasFooter =
    Boolean(language) ||
    starCount !== null ||
    forkCount !== null ||
    Boolean(license) ||
    Boolean(fetched);
  return (
    <ExternalCard
      className="github-card not-prose"
      align={align}
      width={width}
      aria-label={`GitHub repository ${repo.owner}/${repo.repo}`}
    >
      <header className="github-card-header">
        <BookMarked
          className="github-card-repo-icon"
          size={16}
          aria-hidden="true"
        />
        <a
          className="github-card-title"
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="github-card-owner">{repo.owner}</span>
          <span className="github-card-slash">/</span>
          <strong className="github-card-repo">{repo.repo}</strong>
        </a>
        <span
          className={`github-card-badge${archived ? ' github-card-archived' : ''}`}
        >
          {archived ? 'Archived' : 'Public'}
        </span>
        {picture && (
          <a
            className="github-card-avatar-link"
            href={`https://github.com/${repo.owner}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${repo.owner} 的 GitHub 個人頁`}
          >
            <img
              className="github-card-avatar"
              src={picture}
              alt={`${repo.owner} 頭像`}
              width={20}
              height={20}
              loading="lazy"
              decoding="async"
            />
          </a>
        )}
        {controls}
        <a
          className="github-card-mark"
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="在 GitHub 開啟 repository"
        >
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="currentColor"
            role="img"
            aria-label="GitHub"
          >
            <title>GitHub</title>
            <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
          </svg>
        </a>
      </header>
      {description && <p className="github-card-description">{description}</p>}
      {hasFooter && (
        <footer
          className="github-card-footer"
          title={fetched ? `資料擷取於 ${fetched}` : undefined}
        >
          {language && (
            <span className="github-card-language">
              <span
                className="github-card-language-color"
                style={{
                  backgroundColor: LANGUAGE_COLORS[language] ?? '#8b949e',
                }}
                aria-hidden="true"
              />
              <span>{language}</span>
            </span>
          )}
          {starCount !== null && (
            <a
              href={`${repo.url}/stargazers`}
              aria-label={`${stars} stars`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Star size={14} aria-hidden="true" />
              <span>{starCount}</span>
            </a>
          )}
          {forkCount !== null && (
            <a
              href={`${repo.url}/forks`}
              aria-label={`${forks} forks`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <GitFork size={14} aria-hidden="true" />
              <span>{forkCount}</span>
            </a>
          )}
          {license && (
            <span className="github-card-license">
              <Scale size={14} aria-hidden="true" />
              <span>{license}</span>
            </span>
          )}
        </footer>
      )}
    </ExternalCard>
  );
}
