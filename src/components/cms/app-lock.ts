import { signIn } from './request-utils';

type AuthStatus = {
  enabled: boolean;
  signedIn: boolean;
  thisMachine: boolean;
  passkeys?: number;
  lockMinutes?: number;
};

/** True when this device should go to the login (Face ID) page. */
export const lockedOut = (status: AuthStatus) =>
  status.enabled && !status.signedIn && !status.thisMachine;

// The last answer from the server and the last time the app was in use, so
// the lock still holds when the server cannot be reached.
const STATUS_KEY = 'notes-lock-status';
const ACTIVE_KEY = 'notes-lock-active';

/** Offline: is the app past its lock time since it was last used? */
export function offlineLockDue(
  status: AuthStatus | undefined,
  lastActive: number,
  now: number
) {
  const minutes = status?.lockMinutes ?? 0;
  return Boolean(
    status?.enabled &&
      !status.thisMachine &&
      minutes > 0 &&
      lastActive > 0 &&
      now - lastActive > minutes * 60_000
  );
}

const read = <T>(key: string): T | undefined => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
};
const markActive = () => {
  if (!document.querySelector('.app-lock-screen'))
    localStorage.setItem(ACTIVE_KEY, String(Date.now()));
};

/**
 * shortcut: offline the lock is a screen over the app checked by Face ID on
 * this device; the on-device copy itself is not encrypted, so it stops a
 * casual look, not someone with the unlocked phone and developer tools.
 */
function showLockScreen(passkeys: number) {
  if (document.querySelector('.app-lock-screen')) return;
  const screen = document.createElement('div');
  screen.className = 'app-lock-screen';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-modal', 'true');
  screen.setAttribute('aria-label', 'App 已鎖定');
  const title = document.createElement('p');
  title.textContent = '已鎖定';
  const note = document.createElement('p');
  note.textContent = passkeys
    ? '離線中，用 Face ID 在這台裝置上解鎖。'
    : '離線中。這台裝置沒有 Face ID 登入，連線後用密碼解鎖。';
  screen.append(title, note);
  if (passkeys) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '使用 Face ID 解鎖';
    button.addEventListener('click', async () => {
      try {
        await navigator.credentials.get({
          publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            rpId: location.hostname,
            userVerification: 'required',
            timeout: 60_000,
          },
        });
        screen.remove();
        markActive();
      } catch {
        note.textContent = '沒有解鎖，請再試一次。';
      }
    });
    screen.append(button);
  }
  document.body.append(screen);
}

const check = () =>
  fetch('/api/auth/status', { cache: 'no-store' })
    .then((response) => response.json() as Promise<AuthStatus>)
    .then((status) => {
      localStorage.setItem(STATUS_KEY, JSON.stringify(status));
      // The server decided: its lock (the login page) replaces this one.
      document.querySelector('.app-lock-screen')?.remove();
      if (lockedOut(status)) signIn();
      else markActive();
    })
    .catch(() => {
      const status = read<AuthStatus>(STATUS_KEY);
      if (offlineLockDue(status, Number(read(ACTIVE_KEY) ?? 0), Date.now()))
        showLockScreen(status?.passkeys ?? 0);
      else markActive();
    });

/**
 * App 鎖定: the server ends a session left idle past the lock time. While
 * the app is on screen it checks in every minute (so reading counts as use);
 * coming back checks at once, so a locked app goes to Face ID before showing
 * anything new. Offline, the same lock time is kept on this device. Hidden,
 * the page is blurred for the app switcher.
 */
export function startAppLock() {
  const root = document.documentElement;
  void check();
  setInterval(() => {
    if (document.visibilityState === 'visible') void check();
  }, 60_000);
  document.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState === 'hidden';
    root.classList.toggle('app-hidden', hidden);
    if (hidden) markActive();
    else void check();
  });
}
