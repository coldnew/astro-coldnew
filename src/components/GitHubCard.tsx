import { BookMarked, GitFork, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { githubAvatar, githubRepository } from '../lib/github-card';
import {
  ExternalCard,
  ExternalCardBody,
  ExternalCardFooter,
  ExternalCardHeader,
} from './ExternalCard';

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
  return (
    <ExternalCard
      className="github-card not-prose"
      align={align}
      width={width}
      aria-label={`GitHub repository ${repo.owner}/${repo.repo}`}
    >
      <ExternalCardHeader>
        <a
          className="external-card-avatar-link"
          href={`https://github.com/${repo.owner}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${repo.owner} 的 GitHub 個人頁`}
        >
          {picture ? (
            <img
              className="external-card-avatar"
              src={picture}
              alt={`${repo.owner} 頭像`}
              width={24}
              height={24}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="external-card-avatar" aria-hidden="true">
              {repo.owner[0]}
            </span>
          )}
        </a>
        <a
          className="external-card-identity"
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <strong>{repo.repo}</strong>
          <span>{repo.owner}</span>
        </a>
        {controls}
        <a
          className="external-card-mark"
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="在 GitHub 開啟 repository"
        >
          <BookMarked size={17} aria-hidden="true" />
        </a>
      </ExternalCardHeader>
      <ExternalCardBody>
        {description && (
          <p className="github-card-description">{description}</p>
        )}
      </ExternalCardBody>
      <div className="github-card-stats">
        {language && <span>{language}</span>}
        {starCount !== null && (
          <a
            href={`${repo.url}/stargazers`}
            aria-label={`${stars} stars`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Star size={14} aria-hidden="true" />
            {starCount}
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
            {forkCount}
          </a>
        )}
        {license && <span>{license}</span>}
        {archived && <span className="github-card-archived">Archived</span>}
      </div>
      <ExternalCardFooter>
        {fetched && <time dateTime={fetchedAt}>資料擷取於 {fetched}</time>}
        <a href={repo.url} target="_blank" rel="noopener noreferrer">
          在 GitHub 查看 <span aria-hidden="true">↗</span>
        </a>
      </ExternalCardFooter>
    </ExternalCard>
  );
}
