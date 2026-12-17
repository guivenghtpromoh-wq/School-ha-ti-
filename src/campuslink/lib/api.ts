/** CampusLink — client HTTP. Réutilise la session School Haïti (cookie httpOnly + jeton CSRF). */

export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  constructor(status: number, message: string, code?: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

function csrfToken(): string | null {
  const m = document.cookie.match(/(?:^|;\s*)sh_csrf=([^;]*)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

function emitUnauthorized() {
  window.dispatchEvent(new CustomEvent('campuslink:unauthorized'));
}

const BASE = '/api/campuslink';

export async function api<T = any>(path: string, opts: { method?: string; body?: any; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const method = opts.method || 'GET';
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const csrf = csrfToken();
  if (csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      credentials: 'include',
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'NETWORK');
  }
  let data: any = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    if (res.status === 401) emitUnauthorized();
    throw new ApiError(res.status, data?.error || data?.message || 'Erreur', data?.code, data?.requestId);
  }
  return data as T;
}

export const get = <T = any>(path: string, signal?: AbortSignal) => api<T>(path, { signal });
export const post = <T = any>(path: string, body: any = {}) => api<T>(path, { method: 'POST', body });
export const put = <T = any>(path: string, body: any = {}) => api<T>(path, { method: 'PUT', body });
export const patch = <T = any>(path: string, body: any = {}) => api<T>(path, { method: 'PATCH', body });
export const del = <T = any>(path: string, body?: any) => api<T>(path, { method: 'DELETE', body });

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
}

export interface UploadedMedia { id: string; kind: 'VIDEO' | 'IMAGE' | 'CAPTIONS'; mime: string; sizeBytes: number; url: string }

/** Envoi brut d'un média avec progression. Le serveur vérifie la signature binaire du fichier. */
export function uploadMedia(
  blob: Blob,
  purpose: 'POST' | 'COVER' | 'CAPTIONS' | 'AVATAR' | 'COMMUNITY' | 'EVENT' | 'INSTITUTION' | 'DRAFT_SOURCE',
  meta: { durationMs?: number; width?: number; height?: number } = {},
  onProgress?: (pct: number) => void,
): { promise: Promise<UploadedMedia>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<UploadedMedia>((resolve, reject) => {
    xhr.open('POST', `${BASE}/media`);
    xhr.withCredentials = true;
    xhr.timeout = 180000;
    const csrf = csrfToken();
    if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-CL-Purpose', purpose);
    if (meta.durationMs) xhr.setRequestHeader('X-CL-Duration', String(Math.round(meta.durationMs)));
    if (meta.width) xhr.setRequestHeader('X-CL-Width', String(Math.round(meta.width)));
    if (meta.height) xhr.setRequestHeader('X-CL-Height', String(Math.round(meta.height)));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      let data: any = null;
      try { data = JSON.parse(xhr.responseText); } catch { data = null; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else {
        if (xhr.status === 401) emitUnauthorized();
        const message = data?.error
          || (xhr.status === 413 ? 'Fichier trop volumineux. La limite actuelle est de 80 Mo.' : null)
          || (xhr.status === 0 ? 'Envoi interrompu. Vérifiez votre connexion puis réessayez.' : null)
          || 'Le serveur n’a pas pu recevoir ce fichier. Réessayez avec une vidéo MP4 ou WebM.';
        reject(new ApiError(xhr.status, message, data?.code || (xhr.status === 413 ? 'TOO_LARGE' : undefined), data?.requestId));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'Connexion interrompue pendant le transfert. Vérifiez le réseau et réessayez.', 'NETWORK'));
    xhr.ontimeout = () => reject(new ApiError(0, 'Le transfert a dépassé le délai autorisé. Réessayez avec un fichier plus léger ou une connexion plus stable.', 'UPLOAD_TIMEOUT'));
    xhr.onabort = () => reject(new ApiError(0, 'ABORTED', 'ABORTED'));
    xhr.send(blob);
  });
  return { promise, abort: () => xhr.abort() };
}
