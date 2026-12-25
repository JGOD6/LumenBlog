'use client';

/**
 * 后台客户端与 API 的唯一通道。
 *
 * 两个约定：
 * 1. 所有写请求自动带 `x-csrf-token`（值取自非 HttpOnly 的 Cookie），
 *    散落在各组件里手写 header 迟早漏一个，而漏掉的表现是 403 —— 排查成本极高；
 * 2. 永不抛异常，统一返回判别联合。UI 里只要 `if (!res.ok)` 就够，
 *    不需要给每个调用点套 try/catch。
 */

export interface ApiError {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

export type ApiResult<T> =
  | { ok: true; data: T; meta?: Record<string, unknown> }
  | { ok: false; error: ApiError };

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const hit = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);

  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const token = readCookie('lumen_csrf');
    if (token) headers.set('x-csrf-token', token);
  }

  try {
    const response = await fetch(path, { ...init, headers, credentials: 'same-origin' });
    const text = await response.text();
    const payload = text ? (JSON.parse(text) as ApiResult<T>) : null;

    if (!payload) {
      return { ok: false, error: { code: 'INTERNAL', message: `空响应（HTTP ${response.status}）` } };
    }
    if (!response.ok || payload.ok === false) {
      if (payload.ok === false) return payload;
      return { ok: false, error: { code: 'INTERNAL', message: `HTTP ${response.status}` } };
    }
    return payload;
  } catch (error) {
    return {
      ok: false,
      error: { code: 'NETWORK', message: error instanceof Error ? error.message : '网络请求失败' },
    };
  }
}

/** 把错误包络压成一行人类可读的文案 */
export function errorText(error: ApiError): string {
  const field = error.fields ? Object.values(error.fields)[0] : null;
  if (field && field !== error.message) return `${error.message}（${field}）`;
  return error.message;
}
