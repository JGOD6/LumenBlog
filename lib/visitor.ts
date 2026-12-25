/**
 * 匿名访客标识（M3 互动：浏览量 UV、点赞幂等）
 *
 * 为什么不用 IP 哈希：
 * - IP 会被 NAT 合并（一家人、一个公司出口是同一个 IP），UV 会严重低估；
 * - IP 是个人信息，落进 JSON 文件里就是隐私风险。
 *
 * 做法：首次访问发一个随机 UUID 存 Cookie（一年），之后用它当"这个浏览器"的身份。
 * 存进 `data/` 的只有这串随机数，不含任何可追溯信息；访客清 Cookie 就会被当成新访客，
 * 这是所有不依赖账号的统计都有的局限，接受它。
 */
import crypto from 'node:crypto';

export const VISITOR_COOKIE = 'lumen_vid';
/** 一年（秒） */
export const VISITOR_MAX_AGE = 365 * 24 * 60 * 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function newVisitorId(): string {
  return crypto.randomUUID();
}

/** 只接受本系统生成的 UUID v4，其它值（含被篡改的）一律当新访客 */
export function isValidVisitorId(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** 从 Cookie 里取；没有或非法就现造一个，并告诉调用方是否需要写回 Cookie */
export function resolveVisitor(cookieValue: string | undefined): { id: string; isNew: boolean } {
  if (isValidVisitorId(cookieValue)) return { id: cookieValue, isNew: false };
  return { id: newVisitorId(), isNew: true };
}
