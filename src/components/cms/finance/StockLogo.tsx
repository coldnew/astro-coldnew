import { useState } from 'react';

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
