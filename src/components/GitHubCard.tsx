import { BookMarked, GitFork, Star } from 'lucide-react';
import { githubAvatar, githubRepository } from '../lib/github-card';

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
    <article
      className="github-card not-prose"
      data-align={['left', 'center', 'right'].includes(align) ? align : 'left'}
      data-width={
        ['compact', 'wide', 'full'].includes(width) ? width : 'compact'
      }
      aria-label={`GitHub repository ${repo.owner}/${repo.repo}`}
    >
      <header>
        {picture ? (
          <img
            src={picture}
            alt=""
            width={32}
            height={32}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <BookMarked size={24} aria-hidden="true" />
        )}
        <a href={repo.url} target="_blank" rel="noopener noreferrer">
          <span>{repo.owner} /</span> <strong>{repo.repo}</strong>
        </a>
        {archived && <small className="github-card-archived">Archived</small>}
      </header>
      {description && <p className="github-card-description">{description}</p>}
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
      </div>
      <footer>
        GitHub
        {fetched && (
          <>
            {' '}
            · <time dateTime={fetchedAt}>資料擷取於 {fetched}</time>
          </>
        )}
      </footer>
    </article>
  );
}
