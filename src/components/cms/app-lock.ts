import { signIn } from './request-utils';

type AuthStatus = {
  enabled: boolean;
  signedIn: boolean;
  thisMachine: boolean;
  lockMinutes?: number;
};

/** True when this device should go to the login (Face ID) page. */
export const lockedOut = (status: AuthStatus) =>
  status.enabled && !status.signedIn && !status.thisMachine;

const check = () =>
  fetch('/api/auth/status', { cache: 'no-store' })
    .then((response) => response.json() as Promise<AuthStatus>)
    .then((status) => {
      if (lockedOut(status)) signIn();
    })
    // Offline: the app keeps working from its copy.
    .catch(() => {});

/**
 * App 鎖定: the server ends a session left idle past the lock time. While
 * the app is on screen it checks in every minute (so reading counts as use);
 * coming back checks at once, so a locked app goes to Face ID before showing
 * anything new. Hidden, the page is blurred for the app switcher.
 */
export function startAppLock() {
  const root = document.documentElement;
  setInterval(() => {
    if (document.visibilityState === 'visible') void check();
  }, 60_000);
  document.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState === 'hidden';
    root.classList.toggle('app-hidden', hidden);
    if (!hidden) void check();
  });
}
