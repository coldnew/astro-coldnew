// @ts-check
/**
 * Which machines may talk to the notes server. This machine (loopback) is
 * always allowed; `NOTES_ALLOW_FROM` adds IPv4 addresses or CIDR ranges,
 * comma separated (for example a private VPN: `100.64.0.0/10`, the Tailscale range). Everyone
 * else is cut off before any request is read, whatever interface the
 * server listens on.
 *
 * @param {string} [value]
 */
export function parseAllowList(value = '') {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [address, bits = '32'] = item.split('/');
      const base = ipv4(address);
      const size = Number(bits);
      if (base === null || !Number.isInteger(size) || size < 0 || size > 32)
        throw new Error(`NOTES_ALLOW_FROM: invalid address or range "${item}"`);
      const mask = size === 0 ? 0 : (~0 << (32 - size)) >>> 0;
      return { base: (base & mask) >>> 0, mask, label: item };
    });
}

/**
 * @param {unknown} address
 * @returns {number | null}
 */
function ipv4(address) {
  const parts = String(address).split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value >>> 0;
}

/**
 * @param {string | undefined} remoteAddress
 * @param {ReturnType<typeof parseAllowList>} allowList
 */
export function isAllowedClient(remoteAddress, allowList) {
  if (!remoteAddress) return false;
  const address = remoteAddress.replace(/^::ffff:/i, '');
  if (address === '::1' || /^127\./.test(address)) return true;
  const value = ipv4(address);
  if (value === null) return false;
  return allowList.some(({ base, mask }) => (value & mask) >>> 0 === base);
}
