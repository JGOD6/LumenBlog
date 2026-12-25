/**
 * 通用滑动窗口限流（M3）
 *
 * 登录限流写在 `lib/auth.ts` 里（带账号锁定语义，跟这里不是一回事），
 * 这个文件服务于公开写接口（浏览量上报、反应点击）：目标是**防刷**，
 * 不是防爆破 —— 所以只是"每 key 每窗口最多 N 次"，超了就 429，没有锁定期。
 *
 * 局限与 ADR-004 一致：状态在进程内存里，重启清零、多实例各算各的。
 * 本项目单实例部署，够用。
 */

interface Window {
  count: number;
  start: number;
}

const buckets = new Map<string, Window>();
/** 防止 Map 无限增长：超过这个规模就顺手清一遍过期窗口 */
const SWEEP_THRESHOLD = 2000;

function sweep(now: number, windowMs: number): void {
  for (const [key, bucket] of buckets) {
    if (now - bucket.start >= windowMs) buckets.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  /** 被拒时建议等待的秒数 */
  retryAfterSec: number;
  remaining: number;
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  if (buckets.size > SWEEP_THRESHOLD) sweep(now, windowMs);

  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start >= windowMs) {
    buckets.set(key, { count: 1, start: now });
    return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - 1) };
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.start + windowMs - now) / 1000)),
      remaining: 0,
    };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - bucket.count) };
}

/** 仅供测试：清空所有窗口 */
export function resetRateLimit(): void {
  buckets.clear();
}
