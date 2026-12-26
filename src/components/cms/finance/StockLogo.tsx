import { useState } from 'react';
import { monogram } from './account-list';

/**
 * A stock's logo from the notes server (fetched and cached there), or its
 * code when there is none.
 */
export function StockLogo({
  workspace,
  symbol,
  className,
}: {
  workspace: string;
  symbol: string;
  className: string;
}) {
  const [failed, setFailed] = useState('');
  if (failed === symbol)
    return (
      <span className={className} aria-hidden="true">
        {symbol.slice(0, 6)}
      </span>
    );
  return (
    <span className={`${className} fin-logo`} aria-hidden="true">
      <img
        src={`/api/workspace/finance/logo?${new URLSearchParams({ workspace, symbol })}`}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(symbol)}
      />
    </span>
  );
}

/**
 * An account's logo (its bank's icon, fetched and cached by the server), or
 * the first letter of its name when there is none.
 */
export function AccountLogo({
  workspace,
  account,
}: {
  workspace: string;
  account: { id: string; name: string; logo?: string };
}) {
  // The logo source in the address: a changed source is a new image.
  const key = `${account.id}\n${account.logo ?? ''}`;
  const [failed, setFailed] = useState('');
  if (failed === key)
    return (
      <span className="fin-account-icon" aria-hidden="true">
        {monogram(account.name)}
      </span>
    );
  return (
    <span className="fin-account-icon fin-logo" aria-hidden="true">
      <img
        src={`/api/workspace/finance/logo?${new URLSearchParams({ workspace, account: account.id, v: account.logo ?? '' })}`}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(key)}
      />
    </span>
  );
}
