/**
 * 站点统计与反应（FR-401 反应 / FR-402 浏览量）
 *
 * 两块数据、两个文件，都是"只增不改语义"的轻量计数，共用 `lib/fs-store.ts`：
 *
 * - `data/stats.json`     浏览量：站点按天（PV + 见过哪些访客 → 得出 UV）+ 每篇累计与按天
 * - `data/reactions.json` 反应：每篇 × 每种类型的计数与已投票访客（用于幂等）
 *
 * 三条刻意的取舍：
 * 1. **纯函数与读写分离**：`bumpView` / `toggleReaction` / `getTrend` 都不碰文件，
 *    这样能直接单测，文件 IO 只在 `recordView` / `react` 里出现；
 * 2. **有界增长**：`seen`（当天访客）与 `voters`（已投票者）都有上限，超出丢最老的。
 *    代价是"很久以前来过的人再点一次会被算成新的一票"，换来的是文件不会无限膨胀；
 * 3. **只留 90 天日粒度**：更早的日桶直接裁掉，但文章累计 PV 永久保留（它是总数，不占空间）。
 *
 * 这些数字**不进 HTML**：文章页是 SSG，把计数嵌进去会让它变成动态渲染。
 * 前端挂载后自己拉 `/api/reactions`，仪表盘则在服务端直接查。
 */
import path from 'node:path';
import { DATA_DIR, readJson, updateJson } from './fs-store';
import { localDayKey, shiftDayKey } from './date';

export const STATS_FILE = path.join(DATA_DIR, 'stats.json');
export const REACTIONS_FILE = path.join(DATA_DIR, 'reactions.json');

/** 日粒度只保留这么久（天） */
export const KEEP_DAYS = 90;
/** 单日最多记住多少个访客（用于 UV 去重） */
export const MAX_SEEN_PER_DAY = 5000;
/** 每种反应最多记住多少个投票者（用于幂等） */
export const MAX_VOTERS = 5000;

export const REACTION_TYPES = ['like', 'fire', 'insight'] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export function isReactionType(value: unknown): value is ReactionType {
  return typeof value === 'string' && (REACTION_TYPES as readonly string[]).includes(value);
}

/* -------------------------------- 数据结构 -------------------------------- */

export interface DayBucket {
  pv: number;
  /** 当天出现过的访客 id（去重后长度 = UV） */
  seen: string[];
}

export interface PostStats {
  pv: number;
  /** 按天 PV，键为本地日期 `YYYY-MM-DD` */
  days: Record<string, number>;
}

export interface StatsFile {
  version: 1;
  site: Record<string, DayBucket>;
  posts: Record<string, PostStats>;
}

export interface ReactionEntry {
  count: number;
  voters: string[];
}

export type ReactionCounts = Record<ReactionType, number>;

export interface ReactionsFile {
  version: 1;
  posts: Record<string, Partial<Record<ReactionType, ReactionEntry>>>;
}

export function emptyStats(): StatsFile {
  return { version: 1, site: {}, posts: {} };
}

export function emptyReactions(): ReactionsFile {
  return { version: 1, posts: {} };
}

/* -------------------------------- 浏览量 ---------------------------------- */

/**
 * 记一次浏览。不修改入参，返回新对象（便于测试与并行计算）。
 * 站点日桶与文章桶都要 +1；UV 只在当天没见过这个访客时才增长。
 */
export function bumpView(stats: StatsFile, slug: string, visitorId: string, day: string): StatsFile {
  const bucket = stats.site[day] ?? { pv: 0, seen: [] };
  const seen = bucket.seen.includes(visitorId)
    ? bucket.seen
    : [...bucket.seen, visitorId].slice(-MAX_SEEN_PER_DAY);
  const post = stats.posts[slug] ?? { pv: 0, days: {} };

  return {
    version: 1,
    site: { ...stats.site, [day]: { pv: bucket.pv + 1, seen } },
    posts: {
      ...stats.posts,
      [slug]: { pv: post.pv + 1, days: { ...post.days, [day]: (post.days[day] ?? 0) + 1 } },
    },
  };
}

/** 裁掉 `keepDays` 之外的日粒度数据；文章累计 PV 不动 */
export function pruneStats(stats: StatsFile, today: string, keepDays = KEEP_DAYS): StatsFile {
  const cutoff = shiftDayKey(today, -(keepDays - 1));

  const site: Record<string, DayBucket> = {};
  for (const [day, bucket] of Object.entries(stats.site)) {
    if (day >= cutoff) site[day] = bucket;
  }

  const posts: Record<string, PostStats> = {};
  for (const [slug, post] of Object.entries(stats.posts)) {
    const days: Record<string, number> = {};
    for (const [day, count] of Object.entries(post.days)) {
      if (day >= cutoff) days[day] = count;
    }
    posts[slug] = { pv: post.pv, days };
  }

  return { version: 1, site, posts };
}

export interface TrendPoint {
  day: string;
  pv: number;
  uv: number;
}

/** 最近 N 天（含今天）的 PV/UV，缺数据的日期补 0 */
export function getTrend(stats: StatsFile, today: string, days = 7): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = shiftDayKey(today, -offset);
    const bucket = stats.site[day];
    points.push({ day, pv: bucket?.pv ?? 0, uv: bucket?.seen.length ?? 0 });
  }
  return points;
}

export interface Totals {
  totalPv: number;
  todayPv: number;
  todayUv: number;
}

export function getTotals(stats: StatsFile, today: string): Totals {
  const bucket = stats.site[today];
  return {
    totalPv: Object.values(stats.posts).reduce((sum, post) => sum + post.pv, 0),
    todayPv: bucket?.pv ?? 0,
    todayUv: bucket?.seen.length ?? 0,
  };
}

export interface PostViews {
  slug: string;
  pv: number;
}

/** 按 PV 倒序；同 PV 按 slug 字典序，保证结果稳定（不然仪表盘每次刷新顺序都在跳） */
export function getTopPosts(stats: StatsFile, limit = 5): PostViews[] {
  return Object.entries(stats.posts)
    .map(([slug, post]) => ({ slug, pv: post.pv }))
    .filter((item) => item.pv > 0)
    .sort((a, b) => b.pv - a.pv || a.slug.localeCompare(b.slug))
    .slice(0, limit);
}

/** 单篇 PV（列表排序、文章页都用它） */
export function getPostPv(stats: StatsFile, slug: string): number {
  return stats.posts[slug]?.pv ?? 0;
}

/* --------------------------------- 反应 ----------------------------------- */

export function getReactionCounts(file: ReactionsFile, slug: string): ReactionCounts {
  const entry = file.posts[slug] ?? {};
  return {
    like: entry.like?.count ?? 0,
    fire: entry.fire?.count ?? 0,
    insight: entry.insight?.count ?? 0,
  };
}

/** 这个访客点过哪些类型 */
export function getMyReactions(file: ReactionsFile, slug: string, visitorId: string): ReactionType[] {
  const entry = file.posts[slug] ?? {};
  return REACTION_TYPES.filter((type) => entry[type]?.voters.includes(visitorId));
}

export interface ToggleResult {
  file: ReactionsFile;
  counts: ReactionCounts;
  mine: ReactionType[];
  /** 本次操作后该类型是否处于"已点"状态 */
  active: boolean;
}

/**
 * 切换一种反应：点过就取消（-1、移出 voters），没点过就加上（+1）。
 *
 * count 是权威值，voters 只用于幂等判断 —— voters 被上限截断后，
 * 老访客再来点会被当成新票，这是有意的取舍（见文件头注释）。
 */
export function toggleReaction(
  file: ReactionsFile,
  slug: string,
  type: ReactionType,
  visitorId: string,
): ToggleResult {
  const postEntry = file.posts[slug] ?? {};
  const current = postEntry[type] ?? { count: 0, voters: [] };
  const already = current.voters.includes(visitorId);

  const next: ReactionEntry = already
    ? { count: Math.max(0, current.count - 1), voters: current.voters.filter((id) => id !== visitorId) }
    : {
        count: current.count + 1,
        voters: [...current.voters, visitorId].slice(-MAX_VOTERS),
      };

  const nextFile: ReactionsFile = {
    version: 1,
    posts: { ...file.posts, [slug]: { ...postEntry, [type]: next } },
  };

  return {
    file: nextFile,
    counts: getReactionCounts(nextFile, slug),
    mine: getMyReactions(nextFile, slug, visitorId),
    active: !already,
  };
}

/* --------------------------------- 读写 ----------------------------------- */

export function readStats(): StatsFile {
  const value = readJson<StatsFile>(STATS_FILE, emptyStats());
  // 兜底：文件被手工改成 `{}` 或旧格式时不炸，直接当空数据
  return {
    version: 1,
    site: value?.site ?? {},
    posts: value?.posts ?? {},
  };
}

export function readReactions(): ReactionsFile {
  const value = readJson<ReactionsFile>(REACTIONS_FILE, emptyReactions());
  return { version: 1, posts: value?.posts ?? {} };
}

/** 记一次浏览并落盘（串行化，避免并发丢更新） */
export async function recordView(
  slug: string,
  visitorId: string,
  now: Date = new Date(),
): Promise<Totals & { slug: string }> {
  const day = localDayKey(now);
  const next = await updateJson<StatsFile>(STATS_FILE, emptyStats(), (current) =>
    bumpView(
      { version: 1, site: current?.site ?? {}, posts: current?.posts ?? {} },
      slug,
      visitorId,
      day,
    ),
  );
  // 剪枝不阻塞响应：先算好结果再顺手裁一次，失败不影响计数
  const pruned = pruneStats(next, day);
  if (Object.keys(pruned.site).length !== Object.keys(next.site).length) {
    await updateJson<StatsFile>(STATS_FILE, emptyStats(), () => pruned);
  }
  return { ...getTotals(next, day), slug };
}

export interface ReactOutcome {
  counts: ReactionCounts;
  mine: ReactionType[];
  active: boolean;
}

/** 点一次反应并落盘 */
export async function react(slug: string, type: ReactionType, visitorId: string): Promise<ReactOutcome> {
  let outcome: ReactOutcome = {
    counts: { like: 0, fire: 0, insight: 0 },
    mine: [],
    active: false,
  };

  await updateJson<ReactionsFile>(REACTIONS_FILE, emptyReactions(), (current) => {
    const result = toggleReaction(
      { version: 1, posts: current?.posts ?? {} },
      slug,
      type,
      visitorId,
    );
    outcome = { counts: result.counts, mine: result.mine, active: result.active };
    return result.file;
  });

  return outcome;
}
