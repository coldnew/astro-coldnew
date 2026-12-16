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
export const errorText = (err: unknown) =>
  (err instanceof Error ? err.message : String(err)).replace(/^\d{3}: /, '');

export async function fetchJson<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  if (!answersOffline(url, init)) return request<T>(url, init);
  // Already known unreachable: no new wait (a poll watches for the server).
  if (isServingOffline()) return (await readOffline(url)) as T;
  // A read the mirror can answer: give the server a few seconds, then answer
  // from this device so the app opens like a native one.
  const live = request<T>(url, {
    ...init,
    signal: AbortSignal.any([
      ...(init?.signal ? [init.signal] : []),
      AbortSignal.timeout(OFFLINE_READ_TIMEOUT),
    ]),
  });
  try {
    const payload = await live;
    rememberWorkspaces(url, payload);
    setServingOffline(false);
    return payload;
  } catch (error) {
    // HTTP errors are the server's answer; only an unreachable server falls back.
    if (error instanceof HttpError || init?.signal?.aborted) throw error;
    const payload = (await readOffline(url).catch(() => {
      throw error;
    })) as T;
    setServingOffline(true);
    return payload;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json();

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
