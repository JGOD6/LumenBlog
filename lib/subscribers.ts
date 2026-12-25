/**
 * 邮件订阅的订阅者名单（FR-502 收集 / FR-609 列表与导出）
 *
 * 三条刻意的取舍：
 *
 * 1. **本期不发信，因此没有 double opt-in**。收集到的是"有人填了邮箱"，
 *    不是"这个邮箱的主人同意收信"。所以这里的名单**只能当中奖名单用**：
 *    导出后自己发信时，第一封必须是"确认订阅"，并带上退订方式。
 *    文档和后台页面都写明了这一点，别把它当成已验证的收件人列表。
 * 2. **邮箱一律小写归一 + 全表唯一**。`Me@Example.com` 与 `me@example.com`
 *    是同一个人，否则同一个邮箱会被记两遍、导出 CSV 里出现重复行。
 * 3. **退订不删行，只改状态**。删了就再也说不清"这个人曾经订过、后来退了"，
 *    而且他想回来时没法一键恢复。
 *
 * 纯函数（`addSubscriber` / `toCsv` / `validateEmail`）不碰文件，方便单测；
 * 文件 IO 只在 `subscribe` / `readSubscribers` 里出现。
 */
import path from 'node:path';
import { DATA_DIR, readJson, updateJson, writeJson } from './fs-store';

export const SUBSCRIBERS_FILE = path.join(DATA_DIR, 'subscribers.json');

/** 邮箱长度上限（RFC 5321 的 254 太长，这里按实际使用收紧） */
export const EMAIL_MAX = 120;
/** 名单上限：这道门只为"别被脚本刷爆文件"存在 */
export const MAX_SUBSCRIBERS = 5000;

export type SubscriberStatus = 'active' | 'unsubscribed';

export const SUBSCRIBER_STATUSES: readonly SubscriberStatus[] = ['active', 'unsubscribed'];

export interface SubscriberItem {
  /** 已 trim + 小写归一 */
  email: string;
  /** 从哪个入口订的：home / footer / post / manual */
  source: string;
  status: SubscriberStatus;
  createdAt: string;
  /** 状态最近一次变化的时间（首次订阅时等于 createdAt） */
  updatedAt: string;
}

export interface SubscribersFile {
  version: 1;
  items: SubscriberItem[];
}

export function emptySubscribers(): SubscribersFile {
  return { version: 1, items: [] };
}

/* -------------------------------- 校验 -------------------------------- */

/** 只做"明显不是邮箱"的拦截，不追求 RFC 完备：真正的验证只能靠发一封信 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export type EmailCheck = { ok: true; value: string } | { ok: false; message: string };

export function validateEmail(raw: unknown): EmailCheck {
  const email = normalizeEmail(raw);
  if (!email) return { ok: false, message: '请填一个邮箱' };
  if (email.length > EMAIL_MAX) return { ok: false, message: `邮箱太长了（最多 ${EMAIL_MAX} 个字符）` };
  if (!EMAIL_RE.test(email)) return { ok: false, message: '邮箱格式看着不太对，检查一下？' };
  return { ok: true, value: email };
}

/* -------------------------------- 纯函数 -------------------------------- */

export type AddOutcome = 'created' | 'reactivated' | 'exists';

export interface AddResult {
  file: SubscribersFile;
  outcome: AddOutcome;
}

/**
 * 加一个订阅者，返回新文件与结果。**不改入参**（返回新对象），方便单测断言。
 *
 * - 没这邮箱 → 新增 active，outcome = created
 * - 有且 active → 什么都不做，outcome = exists
 * - 有但已退订 → 改回 active，outcome = reactivated（这就是"双端去重"的服务端那一半）
 */
export function addSubscriber(
  file: SubscribersFile,
  input: { email: string; source?: string },
  now = new Date(),
): AddResult {
  const email = normalizeEmail(input.email);
  const stamp = now.toISOString();
  const source = (input.source ?? 'unknown').slice(0, 24);

  const existing = file.items.find((item) => item.email === email);
  if (existing) {
    if (existing.status === 'active') return { file, outcome: 'exists' };
    return {
      file: {
        ...file,
        items: file.items.map((item) =>
          item.email === email ? { ...item, status: 'active' as SubscriberStatus, updatedAt: stamp } : item,
        ),
      },
      outcome: 'reactivated',
    };
  }

  // 满了就从最老的已退订者开始挤掉，直到腾出位置；一个都挤不掉（全 active）就拒绝新增，
  // 宁可丢新人也别丢真人。用 while 而不是 if：文件被人手工改超了也能收敛回上限。
  let items = file.items;
  while (items.length >= MAX_SUBSCRIBERS) {
    const oldestUnsubscribed = items
      .filter((item) => item.status === 'unsubscribed')
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[0];
    if (!oldestUnsubscribed) return { file, outcome: 'exists' };
    items = items.filter((item) => item.email !== oldestUnsubscribed.email);
  }

  const next: SubscriberItem = {
    email,
    source,
    status: 'active',
    createdAt: stamp,
    updatedAt: stamp,
  };
  return { file: { ...file, items: [...items, next] }, outcome: 'created' };
}

/** 名单概况：总数、有效数、按来源分组（仪表盘与后台列表头用它） */
export function summarize(file: SubscribersFile): {
  total: number;
  active: number;
  unsubscribed: number;
  bySource: Record<string, number>;
} {
  const bySource: Record<string, number> = {};
  let active = 0;
  for (const item of file.items) {
    if (item.status === 'active') {
      active += 1;
      bySource[item.source] = (bySource[item.source] ?? 0) + 1;
    }
  }
  return { total: file.items.length, active, unsubscribed: file.items.length - active, bySource };
}

/**
 * 导出 CSV。带 UTF-8 BOM —— 不带的话 Excel 打开中文来源列会全是乱码。
 * 字段一律加引号并转义内部引号：邮箱里理论上不会出现逗号，但来源是外部输入的另一半。
 */
export function toCsv(file: SubscribersFile): string {
  const header = 'email,source,status,createdAt,updatedAt';
  const rows = file.items.map((item) =>
    [item.email, item.source, item.status, item.createdAt, item.updatedAt]
      .map((value) => `"${value.replace(/"/g, '""')}"`)
      .join(','),
  );
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

/* -------------------------------- 文件 IO -------------------------------- */

export function readSubscribers(): SubscribersFile {
  const file = readJson<SubscribersFile>(SUBSCRIBERS_FILE, emptySubscribers());
  if (file?.version !== 1 || !Array.isArray(file.items)) return emptySubscribers();
  return file;
}

export async function subscribe(input: { email: string; source?: string }): Promise<AddOutcome> {
  let outcome: AddOutcome = 'exists';
  await updateJson<SubscribersFile>(SUBSCRIBERS_FILE, emptySubscribers(), (current) => {
    const base = current?.version === 1 && Array.isArray(current.items) ? current : emptySubscribers();
    const result = addSubscriber(base, input);
    outcome = result.outcome;
    return result.file;
  });
  return outcome;
}

/* -------------------------------- 单测用 -------------------------------- */

export function resetSubscribers(): void {
  writeJson(SUBSCRIBERS_FILE, emptySubscribers());
}
