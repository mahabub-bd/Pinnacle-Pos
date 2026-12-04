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
