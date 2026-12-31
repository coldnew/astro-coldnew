import {
  answersOffline,
  isServingOffline,
  OFFLINE_READ_TIMEOUT,
  readOffline,
  rememberWorkspaces,
  setServingOffline,
} from './offline-api';
import { HttpError } from './source-read-failure';

/** A request error for people: without the "409: " status prefix. */
/** Safari says "Load failed", Chrome "Failed to fetch", Firefox "NetworkError…". */
const NETWORK_FAILURE =
  /^(Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?)$/;
export const errorText = (err: unknown) => {
  const text = (err instanceof Error ? err.message : String(err)).replace(
    /^\d{3}: /,
    ''
  );
  return err instanceof TypeError && NETWORK_FAILURE.test(text)
    ? '連不到筆記服務，請稍後再試'
    : text;
};

export async function fetchJson<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  if (!answersOffline(url, init)) return request<T>(url, init);
  // Already known unreachable: no new wait (a poll watches for the server).
  if (isServingOffline()) return (await readOffline(url)) as T;
  // A read the mirror can answer: give the server a few seconds to start
  // answering, then answer from this device so the app opens like a native
  // one. Only the wait for a reply is limited; a slow download still finishes.
  const controller = new AbortController();
  const forward = () => controller.abort(init?.signal?.reason);
  if (init?.signal?.aborted) forward();
  init?.signal?.addEventListener('abort', forward, { once: true });
  const timer = setTimeout(() => controller.abort(), OFFLINE_READ_TIMEOUT);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    clearTimeout(timer);
    const payload = await parse<T>(response);
    rememberWorkspaces(url, payload);
    setServingOffline(false);
    return payload;
  } catch (error) {
    // HTTP errors are the server's answer; only an unreachable server falls back.
    if (error instanceof HttpError || init?.signal?.aborted) throw error;
    const payload = (await readOffline(url).catch(() => unreached(error))) as T;
    setServingOffline(true);
    return payload;
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', forward);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  return parse<T>(await fetch(url, init).catch(unreached));
}

/** Panels show err.message: say it in words, still a TypeError for offline checks. */
const unreached = (error: unknown): never => {
  throw error instanceof TypeError && NETWORK_FAILURE.test(error.message)
    ? new TypeError('連不到筆記服務，這項功能要連線後才能用')
    : error;
};

/** The server asks this device to sign in: open the login page, then return here. */
export function signIn() {
  window.location.assign(
    `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
  );
}

async function parse<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (response.status === 401 && payload.code === 'AUTH') signIn();

  if (!response.ok) {
    throw new HttpError(
      `${response.status}: ${payload.error ?? 'CMS request failed'}`,
      response.status
    );
  }

  return payload as T;
}

export function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      const result = String(reader.result ?? '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    });
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}
