import { HttpError } from './source-read-failure';

/** A request error for people: without the "409: " status prefix. */
export const errorText = (err: unknown) =>
  (err instanceof Error ? err.message : String(err)).replace(/^\d{3}: /, '');

export async function fetchJson<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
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
