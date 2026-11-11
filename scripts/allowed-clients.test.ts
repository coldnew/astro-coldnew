import { expect, test } from 'vitest';
import { isAllowedClient, parseAllowList } from './allowed-clients.mjs';

test('loopback is always allowed, everyone else only when listed', () => {
  const none = parseAllowList('');
  for (const local of ['127.0.0.1', '::1', '::ffff:127.0.0.1'])
    expect(isAllowedClient(local, none)).toBe(true);
  expect(isAllowedClient('192.168.100.20', none)).toBe(false);
  expect(isAllowedClient('10.147.20.5', none)).toBe(false);
  expect(isAllowedClient(undefined, none)).toBe(false);
});

test('a VPN range admits its members only', () => {
  const vpn = parseAllowList('10.147.20.0/24');
  expect(isAllowedClient('10.147.20.5', vpn)).toBe(true);
  expect(isAllowedClient('::ffff:10.147.20.254', vpn)).toBe(true);
  expect(isAllowedClient('10.147.21.5', vpn)).toBe(false);
  expect(isAllowedClient('192.168.100.20', vpn)).toBe(false);
  expect(isAllowedClient('fe80::1', vpn)).toBe(false);
});

test('single addresses and several entries', () => {
  const list = parseAllowList(' 10.0.0.7 , 172.16.0.0/12 ');
  expect(isAllowedClient('10.0.0.7', list)).toBe(true);
  expect(isAllowedClient('10.0.0.8', list)).toBe(false);
  expect(isAllowedClient('172.31.1.1', list)).toBe(true);
});

test('typos fail loudly instead of opening the server', () => {
  for (const bad of ['10.147.20', '10.147.20.0/33', '300.1.1.1', 'zerotier'])
    expect(() => parseAllowList(bad)).toThrow(/NOTES_ALLOW_FROM/);
});
