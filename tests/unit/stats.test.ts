import { describe, expect, it } from 'vitest';
import {
  MAX_SEEN_PER_DAY,
  MAX_VOTERS,
  bumpView,
  emptyReactions,
  emptyStats,
  getMyReactions,
  getPostPv,
  getReactionCounts,
  getTopPosts,
  getTotals,
  getTrend,
  isReactionType,
  pruneStats,
  toggleReaction,
  type ReactionsFile,
  type StatsFile,
} from '@/lib/stats';

const DAY = '2026-12-25';

function ids(count: number, prefix = 'v'): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`);
}

describe('bumpView（浏览量）', () => {
  it('第一次浏览：站点日桶与文章桶各 +1', () => {
    const next = bumpView(emptyStats(), 'hello', 'v1', DAY);

    expect(next.site[DAY].pv).toBe(1);
    expect(next.site[DAY].seen).toEqual(['v1']);
    expect(next.posts.hello.pv).toBe(1);
    expect(next.posts.hello.days[DAY]).toBe(1);
  });

  it('同一访客再来只涨 PV，不涨 UV', () => {
    let stats = bumpView(emptyStats(), 'hello', 'v1', DAY);
    stats = bumpView(stats, 'hello', 'v1', DAY);

    expect(stats.site[DAY].pv).toBe(2);
    expect(stats.site[DAY].seen).toEqual(['v1']);
    expect(stats.posts.hello.pv).toBe(2);
  });

  it('不同访客分别计入 UV', () => {
    let stats = bumpView(emptyStats(), 'hello', 'v1', DAY);
    stats = bumpView(stats, 'hello', 'v2', DAY);
    stats = bumpView(stats, 'other', 'v3', DAY);

    expect(stats.site[DAY].seen).toHaveLength(3);
    expect(stats.site[DAY].pv).toBe(3);
    // 站点 PV 与文章 PV 是两套账：站点记 3 次，hello 只记 2 次
    expect(stats.posts.hello.pv).toBe(2);
    expect(stats.posts.other.pv).toBe(1);
  });

  it('跨天分开记账', () => {
    let stats = bumpView(emptyStats(), 'hello', 'v1', '2026-12-24');
    stats = bumpView(stats, 'hello', 'v1', '2026-12-25');

    expect(stats.posts.hello.pv).toBe(2);
    expect(stats.posts.hello.days['2026-12-24']).toBe(1);
    expect(stats.posts.hello.days['2026-12-25']).toBe(1);
    // 同一个人两天各来一次 → 两天各算 1 个 UV
    expect(stats.site['2026-12-24'].seen).toHaveLength(1);
    expect(stats.site['2026-12-25'].seen).toHaveLength(1);
  });

  it('不修改入参（纯函数）', () => {
    const base: StatsFile = emptyStats();
    bumpView(base, 'hello', 'v1', DAY);
    expect(base.site).toEqual({});
    expect(base.posts).toEqual({});
  });

  it('单日 seen 有上限，超出丢最老的', () => {
    const base: StatsFile = {
      version: 1,
      site: { [DAY]: { pv: MAX_SEEN_PER_DAY, seen: ids(MAX_SEEN_PER_DAY) } },
      posts: {},
    };
    const next = bumpView(base, 'hello', 'newcomer', DAY);

    expect(next.site[DAY].seen).toHaveLength(MAX_SEEN_PER_DAY);
    expect(next.site[DAY].seen.at(-1)).toBe('newcomer');
    expect(next.site[DAY].seen).not.toContain('v0');
  });
});

describe('pruneStats（90 天窗口）', () => {
  it('裁掉窗口外的日桶，但保留文章累计 PV', () => {
    const stats: StatsFile = {
      version: 1,
      site: { '2025-01-01': { pv: 5, seen: ['a'] }, [DAY]: { pv: 2, seen: ['b'] } },
      posts: { hello: { pv: 7, days: { '2025-01-01': 5, [DAY]: 2 } } },
    };

    const pruned = pruneStats(stats, DAY, 90);

    expect(Object.keys(pruned.site)).toEqual([DAY]);
    expect(pruned.posts.hello.pv).toBe(7);
    expect(pruned.posts.hello.days).toEqual({ [DAY]: 2 });
  });

  it('窗口内（第 90 天）的数据保留', () => {
    const stats: StatsFile = {
      version: 1,
      site: { '2026-09-27': { pv: 1, seen: [] } },
      posts: {},
    };
    // 2026-12-25 往前 89 天 = 2026-09-27，正好在窗口边界上
    expect(Object.keys(pruneStats(stats, DAY, 90).site)).toEqual(['2026-09-27']);
    expect(Object.keys(pruneStats(stats, DAY, 89).site)).toEqual([]);
  });
});

describe('getTrend / getTotals', () => {
  it('固定返回 N 天，缺数据补 0，最后一天是今天', () => {
    const stats: StatsFile = {
      version: 1,
      site: { [DAY]: { pv: 4, seen: ['a', 'b'] } },
      posts: {},
    };

    const trend = getTrend(stats, DAY, 7);

    expect(trend).toHaveLength(7);
    expect(trend.at(-1)).toEqual({ day: DAY, pv: 4, uv: 2 });
    expect(trend[0].day).toBe('2026-12-19');
    expect(trend[0].pv).toBe(0);
  });

  it('累计 PV 是所有文章之和', () => {
    const stats: StatsFile = {
      version: 1,
      site: { [DAY]: { pv: 3, seen: ['a'] } },
      posts: { a: { pv: 2, days: {} }, b: { pv: 5, days: {} } },
    };

    expect(getTotals(stats, DAY)).toEqual({ totalPv: 7, todayPv: 3, todayUv: 1 });
  });

  it('空数据不炸', () => {
    expect(getTotals(emptyStats(), DAY)).toEqual({ totalPv: 0, todayPv: 0, todayUv: 0 });
  });
});

describe('getTopPosts / getPostPv', () => {
  const stats: StatsFile = {
    version: 1,
    site: {},
    posts: {
      a: { pv: 3, days: {} },
      b: { pv: 9, days: {} },
      c: { pv: 0, days: {} },
      d: { pv: 3, days: {} },
    },
  };

  it('按 PV 倒序，同 PV 按 slug 稳定排序，过滤掉 0', () => {
    expect(getTopPosts(stats, 5)).toEqual([
      { slug: 'b', pv: 9 },
      { slug: 'a', pv: 3 },
      { slug: 'd', pv: 3 },
    ]);
  });

  it('limit 生效', () => {
    expect(getTopPosts(stats, 1)).toEqual([{ slug: 'b', pv: 9 }]);
  });

  it('getPostPv 对不存在的 slug 返回 0', () => {
    expect(getPostPv(stats, 'b')).toBe(9);
    expect(getPostPv(stats, '不存在的')).toBe(0);
  });
});

describe('toggleReaction（反应）', () => {
  it('第一次点击 +1 并记住访客', () => {
    const result = toggleReaction(emptyReactions(), 'hello', 'like', 'v1');

    expect(result.active).toBe(true);
    expect(result.counts.like).toBe(1);
    expect(result.mine).toEqual(['like']);
  });

  it('再点一次是取消，计数回到 0', () => {
    const first = toggleReaction(emptyReactions(), 'hello', 'like', 'v1');
    const second = toggleReaction(first.file, 'hello', 'like', 'v1');

    expect(second.active).toBe(false);
    expect(second.counts.like).toBe(0);
    expect(second.mine).toEqual([]);
  });

  it('三个人各点一次是 3', () => {
    let file: ReactionsFile = emptyReactions();
    for (const visitor of ['v1', 'v2', 'v3']) {
      file = toggleReaction(file, 'hello', 'like', visitor).file;
    }
    expect(getReactionCounts(file, 'hello').like).toBe(3);
  });

  it('连点 5 次净效果是 +1（与点赞按钮直觉一致）', () => {
    let file: ReactionsFile = emptyReactions();
    let last = toggleReaction(file, 'hello', 'like', 'v1');
    file = last.file;
    for (let i = 0; i < 4; i += 1) {
      last = toggleReaction(file, 'hello', 'like', 'v1');
      file = last.file;
    }

    expect(last.counts.like).toBe(1);
    expect(last.active).toBe(true);
  });

  it('三种类型互不影响', () => {
    let file: ReactionsFile = emptyReactions();
    file = toggleReaction(file, 'hello', 'like', 'v1').file;
    file = toggleReaction(file, 'hello', 'fire', 'v1').file;

    expect(getReactionCounts(file, 'hello')).toEqual({ like: 1, fire: 1, insight: 0 });
    expect(getMyReactions(file, 'hello', 'v1')).toEqual(['like', 'fire']);
  });

  it('不同文章的计数彼此独立', () => {
    let file: ReactionsFile = emptyReactions();
    file = toggleReaction(file, 'a', 'like', 'v1').file;
    file = toggleReaction(file, 'b', 'like', 'v1').file;
    file = toggleReaction(file, 'b', 'like', 'v2').file;

    expect(getReactionCounts(file, 'a').like).toBe(1);
    expect(getReactionCounts(file, 'b').like).toBe(2);
  });

  it('取消到 0 之后不会出现负数', () => {
    const file: ReactionsFile = {
      version: 1,
      posts: { hello: { like: { count: 0, voters: [] } } },
    };
    // voters 里没有这个人，走的是"添加"分支；构造一个 count 为 0 但 voters 有值的畸形数据
    const weird: ReactionsFile = {
      version: 1,
      posts: { hello: { like: { count: 0, voters: ['v1'] } } },
    };
    expect(toggleReaction(file, 'hello', 'like', 'v1').counts.like).toBe(1);
    expect(toggleReaction(weird, 'hello', 'like', 'v1').counts.like).toBe(0);
  });

  it('voters 有上限，超出丢最老的（count 仍是权威值）', () => {
    const voters = ids(MAX_VOTERS);
    const file: ReactionsFile = {
      version: 1,
      posts: { hello: { like: { count: MAX_VOTERS, voters } } },
    };

    const result = toggleReaction(file, 'hello', 'like', 'newcomer');

    expect(result.counts.like).toBe(MAX_VOTERS + 1);
    const stored = result.file.posts.hello?.like;
    expect(stored?.voters).toHaveLength(MAX_VOTERS);
    expect(stored?.voters.at(-1)).toBe('newcomer');
    expect(stored?.voters).not.toContain('v0');
  });

  it('不修改入参', () => {
    const base = emptyReactions();
    toggleReaction(base, 'hello', 'like', 'v1');
    expect(base.posts).toEqual({});
  });
});

describe('getReactionCounts / isReactionType', () => {
  it('没有记录时全 0', () => {
    expect(getReactionCounts(emptyReactions(), 'nope')).toEqual({ like: 0, fire: 0, insight: 0 });
  });

  it('只认三种类型', () => {
    expect(isReactionType('like')).toBe(true);
    expect(isReactionType('fire')).toBe(true);
    expect(isReactionType('insight')).toBe(true);
    expect(isReactionType('clap')).toBe(false);
    expect(isReactionType(1)).toBe(false);
    expect(isReactionType(undefined)).toBe(false);
  });
});
