/**
 * 评论（FR-403 二级嵌套 + 待审，FR-404 反垃圾）
 *
 * 数据形状刻意压到最简 —— `data/comments.json` 里只有一条数组：
 *
 *   { version: 1, items: [{ id, slug, parentId, nickname, content, createdAt, status, visitorId }] }
 *
 * 几个决定，写在这里省得后来人再猜：
 *
 * 1. **不存邮箱、不存 IP**。没有发信通道（FR-502 未做），收邮箱等于"存了却不用"，
 *    只有隐私成本没有收益；IP 只用于内存限流，请求结束就丢。访客身份沿用
 *    M3.1 的匿名 Cookie（`lumen_vid`），只拿来防"同一人 5 分钟内重复提交"。
 * 2. **content 存原文，渲染时才转义**。原文是唯一真相：以后想改渲染规则（比如放开
 *    更多语法）不用迁移历史数据。渲染入口只有一个 `renderCommentHtml`，它的第一步
 *    就是 `escapeHtml` —— 先把用户输入彻底变成文本，再在文本上套白名单标签。
 *    这个顺序反了就是 XSS。
 * 3. **只允许一级回复**（顶层 + 回复）。二级以上的嵌套在窄屏上会挤成一条竖线，
 *    而且讨论串超过两层后基本没人看得懂谁在回谁。
 * 4. **状态机只有三态**：pending → approved / rejected。没做"垃圾箱"独立页签，
 *    rejected 在审核台用筛选项看。
 */
import path from 'node:path';
import { DATA_DIR, readJson, updateJson } from './fs-store';
import { escapeHtml, hashString } from './text';

export const COMMENTS_FILE = path.join(DATA_DIR, 'comments.json');

/**
 * 留言板用的保留 slug（FR-405）。
 *
 * 留言板不依附任何文章，但它需要的防护（反垃圾、限流、待审、审核台、级联删除）
 * 和评论区一模一样。所以不另建一套表和一串接口，只用这个不可能撞上真实文章名的
 * slug（文章 slug 由标题生成，只含小写字母数字与连字符，不可能以 `__` 开头），
 * 把它当成"一个永不过期的页面"塞进同一张表。
 */
export const GUESTBOOK_SLUG = '__guestbook__';

export function isGuestbook(slug: string): boolean {
  return slug === GUESTBOOK_SLUG;
}

/** 昵称长度区间（按字符数，trim 之后算） */
export const NICKNAME_MIN = 1;
export const NICKNAME_MAX = 20;
/** 正文长度区间 */
export const CONTENT_MIN = 2;
export const CONTENT_MAX = 1000;
/** 评论总数上限，超出后从最老的开始裁（防止文件无限长大） */
export const MAX_ITEMS = 5000;
/** 提交耗时阈值：从打开页面到点提交不足这么久，判机器人 */
export const MIN_SUBMIT_MS = 3000;
/** 同一访客在这段时间内提交完全相同的内容，视为重复提交 */
export const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

export type CommentStatus = 'pending' | 'approved' | 'rejected';

export const COMMENT_STATUSES: readonly CommentStatus[] = ['pending', 'approved', 'rejected'];

export function isCommentStatus(value: unknown): value is CommentStatus {
  return typeof value === 'string' && (COMMENT_STATUSES as readonly string[]).includes(value);
}

export interface CommentItem {
  id: string;
  slug: string;
  parentId: string | null;
  nickname: string;
  /** 用户输入的原始文本（未转义），渲染见 renderCommentHtml */
  content: string;
  createdAt: string;
  status: CommentStatus;
  /** 匿名访客 id，仅用于防重复提交，**不对外返回** */
  visitorId: string;
}

export interface CommentsFile {
  version: 1;
  items: CommentItem[];
}

export function emptyComments(): CommentsFile {
  return { version: 1, items: [] };
}

/* -------------------------------- 渲染 ----------------------------------- */

const SAFE_URL = /^https?:\/\/[^\s<>"'`]+$/i;
/**
 * 转义后仍出现在 URL 里的引号/尖括号实体，说明原始 URL 带了这些字符。
 * 虽然 `&quot;` 不会真的闭合属性（浏览器不会把它当引号），但一个正常链接
 * 不会长得像注入尝试，直接不生成链接更省心。
 */
const SUSPICIOUS_URL_ENTITY = /&(?:quot|#39|lt|gt);/i;

/**
 * 迷你 Markdown → 安全 HTML。**唯一**的评论渲染入口。
 *
 * 顺序不能改：先 escapeHtml 把整段变成纯文本，再在文本上做替换。
 * 反过来（先替换再加标签）等于让用户输入进了解析器，`<img onerror>` 就会活下来。
 *
 * 支持的语法：行内代码、链接（仅 http/https）、粗体、斜体、换行。
 * 不支持的（标题、列表、图片、HTML）一律按字面文本显示 —— 这是特性不是缺陷：
 * 评论区的排版越简单，越不用为它维护一套渲染器。
 */
export function renderCommentHtml(raw: string): string {
  // 先剔除占位符会用到的控制字符，防止用户原文伪造占位
  const cleaned = raw.replace(/\u0000/g, '');
  let text = escapeHtml(cleaned.trim());

  const slots: string[] = [];
  const hold = (html: string): string => {
    slots.push(html);
    return `\u0000${slots.length - 1}\u0000`;
  };

  // 1. 行内代码优先占位（内部不再解析任何语法）
  text = text.replace(/`([^`\n]{1,200})`/g, (_whole, code: string) => hold(`<code>${code}</code>`));

  // 2. 链接：[文字](url)。url 不像 http(s) 就原样保留文字，不生成 a 标签。
  //    此时 url 已被 escapeHtml 处理过，属性里不可能出现裸引号；SAFE_URL 是第二道闸。
  text = text.replace(
    /\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g,
    (whole, label: string, url: string) =>
      SAFE_URL.test(url) && !SUSPICIOUS_URL_ENTITY.test(url)
        ? hold(`<a href="${url}" rel="nofollow ugc noopener noreferrer" target="_blank">${label}</a>`)
        : whole,
  );

  // 3. 粗体先于斜体，否则 `**x**` 会被斜体规则先啃掉一层星号
  text = text.replace(/\*\*([^*\n]{1,300})\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]{1,300})\*(?!\*)/g, '$1<em>$2</em>');

  // 4. 换行（连续空行折叠成一个换行，避免评论区被空行撑开）
  text = text.replace(/\n{2,}/g, '\n').replace(/\n/g, '<br />');

  // 5. 还原占位
  return text.replace(/\u0000(\d+)\u0000/g, (_whole, index: string) => slots[Number(index)] ?? '');
}

/* -------------------------------- 校验 ----------------------------------- */

export interface CommentInput {
  slug: string;
  nickname: string;
  content: string;
  parentId?: string | null;
  /** 蜜罐字段：正常用户看不见也填不到，机器人会填 */
  website?: string;
  /** 客户端打开表单的时间戳（毫秒） */
  renderedAt?: number;
  visitorId: string;
}

export type ValidateResult =
  | { ok: true; value: { nickname: string; content: string } }
  | { ok: false; field: string; message: string };

/** 字段级校验。只做"格式对不对"，是否放行由 checkSpam 与人工审核决定 */
export function validateComment(raw: { nickname?: unknown; content?: unknown }): ValidateResult {
  const nickname = typeof raw.nickname === 'string' ? raw.nickname.trim() : '';
  const content = typeof raw.content === 'string' ? raw.content.trim() : '';

  if (!nickname) return { ok: false, field: 'nickname', message: '请填一个昵称' };
  if (nickname.length > NICKNAME_MAX) {
    return { ok: false, field: 'nickname', message: `昵称最多 ${NICKNAME_MAX} 个字` };
  }
  // 控制字符（含换行）在昵称里没有意义，只会被拿来做视觉欺骗
  if (/[\u0000-\u001f\u007f]/.test(nickname)) {
    return { ok: false, field: 'nickname', message: '昵称里有不能显示的字符' };
  }

  if (content.length < CONTENT_MIN) return { ok: false, field: 'content', message: '说点什么吧' };
  if (content.length > CONTENT_MAX) {
    return { ok: false, field: 'content', message: `正文最多 ${CONTENT_MAX} 字（现在 ${content.length}）` };
  }

  return { ok: true, value: { nickname, content } };
}

/** 命中这些词直接拒收。宁可误杀也不放进去 —— 个人博客没人天天盯着垃圾评论 */
const SPAM_PATTERNS: RegExp[] = [
  /加\s*微信/i,
  /微信号/i,
  /代开.{0,4}发票/,
  /博彩|赌博|六合彩|时时彩/,
  /casino|viagra|cialis|porn/i,
  /[a-z0-9-]+\.(?:top|xyz|buzz|loan|click)\b/i,
];

/**
 * 反垃圾判定结果，刻意分成两种拦截：
 *
 * - `honeypot` / `too-fast`：只有机器人会这样提交 → 接口假装成功、不落库，
 *   不给对方任何"我发现了"的信号。
 * - `too-many-links` / `keyword`：真人也会踩到 → 返回 400 并说明怎么改，
 *   否则真人会以为站点坏了。
 */
export type SpamVerdict =
  | { blocked: false }
  | { blocked: true; reason: 'honeypot' | 'too-fast' }
  | { blocked: true; reason: 'too-many-links' | 'keyword'; message: string };

const SPAM_MESSAGES = {
  'too-many-links': '正文里链接太多了（最多 2 个），删掉几个再发',
  keyword: '正文里有被拦截的词，换个说法试试',
} as const;

/** 反垃圾判定（不碰文件，纯函数） */
export function checkSpam(input: {
  website?: unknown;
  renderedAt?: unknown;
  content: string;
  now?: number;
}): SpamVerdict {
  // 1. 蜜罐：只有机器人会填这个字段
  if (typeof input.website === 'string' && input.website.trim() !== '') {
    return { blocked: true, reason: 'honeypot' };
  }

  // 2. 提交耗时：人从看到表单到打字完不会 3 秒内完成
  const now = input.now ?? Date.now();
  const renderedAt = typeof input.renderedAt === 'number' ? input.renderedAt : Number.NaN;
  if (!Number.isFinite(renderedAt) || now - renderedAt < MIN_SUBMIT_MS) {
    return { blocked: true, reason: 'too-fast' };
  }
  // 时钟偏差保护：客户端时间比服务器还晚 5 分钟以上，同样可疑
  if (renderedAt - now > 5 * 60 * 1000) {
    return { blocked: true, reason: 'too-fast' };
  }

  // 3. 外链数量：正常讨论很少塞三个以上链接
  const links = input.content.match(/https?:\/\//gi)?.length ?? 0;
  if (links > 2) {
    return { blocked: true, reason: 'too-many-links', message: SPAM_MESSAGES['too-many-links'] };
  }

  // 4. 关键词
  if (SPAM_PATTERNS.some((pattern) => pattern.test(input.content))) {
    return { blocked: true, reason: 'keyword', message: SPAM_MESSAGES.keyword };
  }

  return { blocked: false };
}

/** 同一访客短时间内提交完全相同的内容 → 重复提交 */
export function isDuplicate(file: CommentsFile, input: { visitorId: string; content: string }, now = Date.now()): boolean {
  const content = input.content.trim();
  return file.items.some(
    (item) =>
      item.visitorId === input.visitorId &&
      item.content.trim() === content &&
      now - Date.parse(item.createdAt) < DUPLICATE_WINDOW_MS,
  );
}

/* -------------------------------- 写入 ----------------------------------- */

export function newCommentId(now = new Date()): string {
  const stamp = now.getTime().toString(36);
  const rand = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `c_${stamp}${rand}`;
}

export interface AddResult {
  file: CommentsFile;
  item: CommentItem;
}

/**
 * 追加一条待审评论。parentId 指向的必须是**同一篇**文章下的顶层评论，且没有被拒，
 * 否则退化成顶层评论（宁可放平，也不接受指向不存在节点的孤儿回复）。
 *
 * 为什么允许父评论还在「待审」：审核流程里最常见的一幕是"读者 A 留言、读者 B 回复，
 * 作者一起通过这两条"。若只认 approved，B 的回复在提交那一刻就被放平成顶层，
 * 等作者通过后前台会看到两条并排的独立评论，看不出谁在回谁 —— 层级信息永久丢失。
 * 允许挂 pending 父不会造成悬空：`buildTree` 只组装 approved 条目，父没通过时
 * 子会被降级为顶层（见下方 buildTree 的孤儿处理），子通过了父被拒也一样。
 */
export function addComment(
  file: CommentsFile,
  input: {
    slug: string;
    nickname: string;
    content: string;
    parentId?: string | null;
    visitorId: string;
    now?: Date;
  },
): AddResult {
  const now = input.now ?? new Date();
  const parent = input.parentId
    ? file.items.find(
        (item) =>
          item.id === input.parentId &&
          item.slug === input.slug &&
          item.status !== 'rejected' &&
          item.parentId === null,
      )
    : undefined;

  const item: CommentItem = {
    id: newCommentId(now),
    slug: input.slug,
    parentId: parent ? parent.id : null,
    nickname: input.nickname.trim(),
    content: input.content.trim(),
    createdAt: now.toISOString(),
    status: 'pending',
    visitorId: input.visitorId,
  };

  const items = [...file.items, item].slice(-MAX_ITEMS);
  return { file: { version: 1, items }, item };
}

export type ReviewAction = 'approve' | 'reject' | 'delete';

export function isReviewAction(value: unknown): value is ReviewAction {
  return value === 'approve' || value === 'reject' || value === 'delete';
}

export interface ReviewResult {
  file: CommentsFile;
  /** 实际受影响的条数（不存在的 id 不算） */
  changed: number;
}

/** 批量审核：通过 / 拒绝 / 删除 */
export function reviewComments(file: CommentsFile, ids: string[], action: ReviewAction): ReviewResult {
  const target = new Set(ids);

  if (action === 'delete') {
    const items = file.items.filter((item) => !target.has(item.id));
    return { file: { version: 1, items }, changed: file.items.length - items.length };
  }

  const status: CommentStatus = action === 'approve' ? 'approved' : 'rejected';
  let changed = 0;
  const items = file.items.map((item) => {
    if (!target.has(item.id) || item.status === status) return item;
    changed += 1;
    return { ...item, status };
  });

  return { file: { version: 1, items }, changed };
}

/** 删除时把子评论一并带走（审核台的"删除"按钮走这条） */
export function reviewWithCascade(file: CommentsFile, ids: string[], action: ReviewAction): ReviewResult {
  if (action !== 'delete') return reviewComments(file, ids, action);

  const target = new Set(ids);
  for (const item of file.items) {
    if (item.parentId && target.has(item.parentId)) target.add(item.id);
  }
  return reviewComments(file, [...target], action);
}

/* -------------------------------- 读取 ----------------------------------- */

export interface CommentNode {
  item: CommentItem;
  replies: CommentItem[];
}

const byCreatedAsc = (a: CommentItem, b: CommentItem): number => a.createdAt.localeCompare(b.createdAt);

/**
 * 组装二级树。只接受已通过（approved）的条目 —— 调用方负责先筛。
 * 孤儿回复（父评论被删/未通过）降级为顶层，不让读者看到"回复了但父评论不见了"的空洞。
 */
export function buildTree(items: CommentItem[]): CommentNode[] {
  const approved = items.filter((item) => item.status === 'approved').sort(byCreatedAsc);
  const ids = new Set(approved.map((item) => item.id));
  const roots: CommentNode[] = [];
  const index = new Map<string, CommentNode>();

  for (const item of approved) {
    if (item.parentId && ids.has(item.parentId)) continue;
    const node: CommentNode = { item, replies: [] };
    index.set(item.id, node);
    roots.push(node);
  }

  for (const item of approved) {
    if (!item.parentId || !ids.has(item.parentId)) continue;
    const parent = index.get(item.parentId);
    if (parent) parent.replies.push(item);
    else roots.push({ item, replies: [] });
  }

  return roots;
}

/** 某篇文章的评论区（已通过，二级树） */
export function getCommentTree(file: CommentsFile, slug: string): CommentNode[] {
  return buildTree(file.items.filter((item) => item.slug === slug && item.status === 'approved'));
}

export function countComments(file: CommentsFile, slug?: string): number {
  return file.items.filter((item) => item.status === 'approved' && (!slug || item.slug === slug)).length;
}

export function countPending(file: CommentsFile): number {
  return file.items.filter((item) => item.status === 'pending').length;
}

/** 后台某篇文章的评论（全部状态，正序） */
export function listBySlug(file: CommentsFile, slug: string): CommentItem[] {
  return file.items.filter((item) => item.slug === slug).sort(byCreatedAsc);
}

/* --------------------------------- 读写 ----------------------------------- */

export function readComments(): CommentsFile {
  const value = readJson<CommentsFile>(COMMENTS_FILE, emptyComments());
  return { version: 1, items: Array.isArray(value?.items) ? value.items : [] };
}

/** 提交一条评论并落盘（串行化，避免并发丢更新） */
export async function submitComment(input: {
  slug: string;
  nickname: string;
  content: string;
  parentId?: string | null;
  visitorId: string;
  now?: Date;
}): Promise<CommentItem> {
  let created: CommentItem | null = null;
  await updateJson<CommentsFile>(COMMENTS_FILE, emptyComments(), (current) => {
    const result = addComment({ version: 1, items: Array.isArray(current?.items) ? current.items : [] }, input);
    created = result.item;
    return result.file;
  });
  if (!created) throw new Error('评论写入失败');
  return created;
}

/** 批量审核并落盘 */
export async function reviewCommentStore(ids: string[], action: ReviewAction): Promise<ReviewResult> {
  let result: ReviewResult = { file: emptyComments(), changed: 0 };
  await updateJson<CommentsFile>(COMMENTS_FILE, emptyComments(), (current) => {
    result = reviewWithCascade(
      { version: 1, items: Array.isArray(current?.items) ? current.items : [] },
      ids,
      action,
    );
    return result.file;
  });
  return result;
}

/* --------------------------------- 头像 ----------------------------------- */

const AVATAR_HUES = [18, 38, 88, 152, 190, 212, 246, 274, 316, 340];

/** 由昵称派生一个稳定的色相，前台用它画字母头像（不请求任何外部服务） */
export function avatarHue(nickname: string): number {
  return AVATAR_HUES[hashString(nickname) % AVATAR_HUES.length];
}
