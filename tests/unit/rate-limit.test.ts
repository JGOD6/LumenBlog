import { beforeEach, describe, expect, it } from 'vitest';
import { rateLimit, resetRateLimit } from '@/lib/rate-limit';

beforeEach(() => {
  resetRateLimit();
});

describe('rateLimit', () => {
  it('窗口内放行前 limit 次，第 limit+1 次拒绝', () => {
    const results = Array.from({ length: 4 }, () => rateLimit('k', 3, 60_000, 1000));

    expect(results.map((item) => item.allowed)).toEqual([true, true, true, false]);
    expect(results[3].remaining).toBe(0);
    expect(results[3].retryAfterSec).toBeGreaterThan(0);
  });

  it('窗口过期后重新计数', () => {
    for (let i = 0; i < 3; i += 1) rateLimit('k', 3, 60_000, 1000);
    expect(rateLimit('k', 3, 60_000, 1001).allowed).toBe(false);

    // 窗口起点 + 60s 之后
    expect(rateLimit('k', 3, 60_000, 61_000).allowed).toBe(true);
  });

  it('retryAfterSec 是剩余等待秒数（向上取整，至少 1）', () => {
    rateLimit('k', 1, 60_000, 1000); // 用掉唯一一次
    const blocked = rateLimit('k', 1, 60_000, 30_000);

    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(31); // 1000 + 60000 - 30000 = 31000ms
  });

  it('不同 key 互不影响', () => {
    rateLimit('a', 1, 60_000, 1000);
    expect(rateLimit('a', 1, 60_000, 1000).allowed).toBe(false);
    expect(rateLimit('b', 1, 60_000, 1000).allowed).toBe(true);
  });

  it('remaining 递减到 0', () => {
    expect(rateLimit('k', 3, 60_000, 1000).remaining).toBe(2);
    expect(rateLimit('k', 3, 60_000, 1000).remaining).toBe(1);
    expect(rateLimit('k', 3, 60_000, 1000).remaining).toBe(0);
  });
});
