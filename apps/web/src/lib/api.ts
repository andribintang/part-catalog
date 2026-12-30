import type { ApiErrorBody, PageMeta } from '@pkh/shared';
import { setCachedAt } from './connectivity.ts';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      ...(body instanceof FormData && { body }),
      ...(body !== undefined && !(body instanceof FormData) && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Tidak dapat terhubung. Periksa koneksi internet Anda.');
  }
  if (method === 'GET') setCachedAt(res.headers.get('X-Cached-At'));
  if (res.status === 204) return undefined as T;

  const json = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok || json === null) {
    const e = json?.error;
    throw new ApiError(res.status, e?.code ?? 'UNKNOWN', e?.message ?? 'Terjadi gangguan. Coba lagi nanti.', e?.fields);
  }
  return json;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export const api = {
  get: <T>(path: string) => request<{ data: T }>('GET', path).then((r) => r.data),
  page: <T>(path: string) => request<Page<T>>('GET', path),
  post: <T = void>(path: string, body?: unknown) => request<{ data: T } | undefined>('POST', path, body).then((r) => r?.data as T),
  delete: (path: string, body?: unknown) => request<void>('DELETE', path, body),
  put: (path: string, body: unknown) => request<void>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<{ data: T }>('PATCH', path, body).then((r) => r.data),
};

/** Unggahan dengan laporan kemajuan; fetch belum mendukungnya di semua browser. */
export function uploadWithProgress<T>(path: string, body: FormData, onProgress: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/v1${path}`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK', 'Unggahan terputus. Periksa koneksi lalu coba lagi.'));
    xhr.onload = () => {
      const json = xhr.response as ({ data: T } & Partial<ApiErrorBody>) | null;
      if (xhr.status < 300 && json) return resolve(json.data);
      const e = json?.error;
      const message = xhr.status === 413 ? 'Ukuran file melebihi batas server' : 'Unggahan gagal. Coba lagi nanti.';
      reject(new ApiError(xhr.status, e?.code ?? 'UNKNOWN', e?.message ?? message, e?.fields));
    };
    xhr.send(body);
  });
}
