/**
 * API 响应包络与错误码（对齐 docs/04 §0.1–0.2）
 *
 * 所有 route handler 只允许用这里的 helper 返回，保证前端只需处理一种形状：
 *   成功 { ok: true, data, meta? }
 *   失败 { ok: false, error: { code, message, fields? } }
 */
import { NextResponse } from 'next/server';

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export function ok<T>(data: T, meta?: Record<string, unknown>): NextResponse {
  return NextResponse.json(meta ? { ok: true, data, meta } : { ok: true, data });
}

export function fail(
  code: ErrorCode,
  message: string,
  extra: { fields?: Record<string, string>; retryAfterSec?: number } = {},
): NextResponse {
  const headers = new Headers();
  if (extra.retryAfterSec) headers.set('Retry-After', String(extra.retryAfterSec));
  return NextResponse.json(
    { ok: false, error: { code, message, ...(extra.fields ? { fields: extra.fields } : {}) } },
    { status: STATUS[code], headers },
  );
}

/** 未预期异常：日志留全量，响应只给通用文案，不泄漏堆栈 */
export function internal(error: unknown, message = '服务器开小差了，请重试'): NextResponse {
  console.error('[api] 未预期异常：', error);
  return fail('INTERNAL', message);
}

/** 读 JSON body，非法 JSON 直接抛 400 语义的错误 */
export class BodyError extends Error {
  code: ErrorCode;
  fields?: Record<string, string>;
  constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

export async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  const type = request.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    throw new BodyError('BAD_REQUEST', 'Content-Type 必须是 application/json');
  }
  try {
    return (await request.json()) as T;
  } catch {
    throw new BodyError('BAD_REQUEST', '请求体不是合法 JSON');
  }
}

export function bodyErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof BodyError) {
    return fail(error.code, error.message, { fields: error.fields });
  }
  return null;
}
