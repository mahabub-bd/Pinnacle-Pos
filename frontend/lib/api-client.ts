const RAW_API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').trim();
const API_BASE = RAW_API_BASE.replace(/\/+$/, '').replace(/\/api$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/api/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (url.startsWith('/') && API_BASE) {
    return `${API_BASE}${url}`;
  }
  return url;
}

export async function posFetch<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
  },
): Promise<T> {
  const url = apiUrl(path);
  const res = await fetch(url, {
    method: options?.method ?? 'GET',
    credentials: 'include',
    headers: options?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data !== null && 'message' in data
        ? String((data as { message: unknown }).message)
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

/**
 * Fetches a binary export (e.g. an .xlsx workbook) with the session cookie and
 * saves it via a temporary object URL. Throws with the server's message when the
 * request fails, so a permission error surfaces as a toast instead of a save.
 */
export async function posDownload(path: string, fallbackFilename: string): Promise<string> {
  const res = await fetch(apiUrl(path), {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    let message = `Download failed (${res.status})`;
    if (text) {
      try {
        const parsed = JSON.parse(text) as { message?: unknown };
        if (typeof parsed?.message === 'string') message = parsed.message;
      } catch {
        message = text.slice(0, 200) || message;
      }
    }
    throw new Error(message);
  }

  const filename =
    filenameFromDisposition(res.headers.get('Content-Disposition')) ?? fallbackFilename;
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
  return filename;
}

export async function posUpload<T>(path: string, formData: FormData): Promise<T> {
  const url = apiUrl(path);
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    body: formData,
    cache: 'no-store',
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data !== null && 'message' in data
        ? String((data as { message: unknown }).message)
        : typeof data === 'object' && data !== null && 'error' in data
          ? String((data as { error: unknown }).error)
          : `Upload failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}
