import { describe, expect, it } from 'vitest';
import {
  EMAIL_MAX,
  MAX_SUBSCRIBERS,
  addSubscriber,
  emptySubscribers,
  normalizeEmail,
  summarize,
  toCsv,
  validateEmail,
  type SubscriberItem,
  type SubscribersFile,
} from '@/lib/subscribers';

const NOW = new Date('2026-12-25T08:00:00.000Z');

function item(overrides: Partial<SubscriberItem> = {}): SubscriberItem {
  return {
    email: 'a@example.com',
    source: 'home',
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function file(items: SubscriberItem[]): SubscribersFile {
  return { version: 1, items };
}

describe('normalizeEmail / validateEmail', () => {
  it('去掉首尾空格并转小写', () => {
    expect(normalizeEmail('  Me@Example.COM ')).toBe('me@example.com');
  });

  it('非字符串归一为空串', () => {
    expect(normalizeEmail(null)).toBe('');
    expect(normalizeEmail(42)).toBe('');
    expect(normalizeEmail(undefined)).toBe('');
  });

  it('接受常见写法', () => {
    for (const email of ['a@b.co', 'first.last+tag@sub.example.com', 'x_y-z@example.io']) {
      expect(validateEmail(email).ok).toBe(true);
    }
  });

  it('拒绝空、没有 @、没有点、点后只有一位、带空格', () => {
    for (const email of ['', '   ', 'abc', 'a@b', 'a@b.c', 'a b@example.com', 'a@@b.com']) {
      expect(validateEmail(email).ok).toBe(false);
    }
  });

  it('超长邮箱被拒，错误信息带上限', () => {
    const long = `${'a'.repeat(EMAIL_MAX)}@example.com`;
    const result = validateEmail(long);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(String(EMAIL_MAX));
  });

  it('通过校验时返回值是归一化后的', () => {
    const result = validateEmail('  ME@Example.com ');
    expect(result).toEqual({ ok: true, value: 'me@example.com' });
  });
});

describe('addSubscriber', () => {
  it('新邮箱 → created，写入 active 并记下来源', () => {
    const { file: next, outcome } = addSubscriber(emptySubscribers(), { email: 'New@Example.com', source: 'home' }, NOW);
    expect(outcome).toBe('created');
    expect(next.items).toHaveLength(1);
    expect(next.items[0]).toMatchObject({
      email: 'new@example.com',
      source: 'home',
      status: 'active',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  it('已有且 active → exists，且文件对象原样返回（不做无意义写入）', () => {
    const base = file([item()]);
    const result = addSubscriber(base, { email: 'A@example.com' }, NOW);
    expect(result.outcome).toBe('exists');
    expect(result.file).toBe(base);
  });

  it('已退订 → reactivated，状态改回 active 并刷新 updatedAt，createdAt 不变', () => {
    const base = file([item({ status: 'unsubscribed', updatedAt: '2026-12-10T00:00:00.000Z' })]);
    const { file: next, outcome } = addSubscriber(base, { email: 'a@example.com' }, NOW);
    expect(outcome).toBe('reactivated');
    expect(next.items[0].status).toBe('active');
    expect(next.items[0].updatedAt).toBe(NOW.toISOString());
    expect(next.items[0].createdAt).toBe('2026-12-01T00:00:00.000Z');
  });

  it('大小写不同视为同一个邮箱，不会新增第二行', () => {
    const base = file([item({ email: 'a@example.com' })]);
    const { file: next, outcome } = addSubscriber(base, { email: 'A@EXAMPLE.COM' }, NOW);
    expect(outcome).toBe('exists');
    expect(next.items).toHaveLength(1);
  });

  it('不改入参：原文件的 items 不变', () => {
    const base = file([item({ status: 'unsubscribed' })]);
    const snapshot = JSON.stringify(base);
    addSubscriber(base, { email: 'a@example.com' }, NOW);
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  it('来源缺省为 unknown，且被截到 24 字符', () => {
    const long = 'x'.repeat(40);
    const a = addSubscriber(emptySubscribers(), { email: 'a@example.com' }, NOW).file;
    expect(a.items[0].source).toBe('unknown');
    const b = addSubscriber(emptySubscribers(), { email: 'b@example.com', source: long }, NOW).file;
    expect(b.items[0].source).toHaveLength(24);
  });

  it('满员时挤掉最老的已退订者，仍然收下新人', () => {
    const items: SubscriberItem[] = [];
    for (let i = 0; i < MAX_SUBSCRIBERS - 2; i += 1) {
      items.push(item({ email: `u${i}@example.com` }));
    }
    items.push(
      item({ email: 'old-off@example.com', status: 'unsubscribed', updatedAt: '2026-01-01T00:00:00.000Z' }),
      item({ email: 'new-off@example.com', status: 'unsubscribed', updatedAt: '2026-06-01T00:00:00.000Z' }),
    );
    const { file: next, outcome } = addSubscriber(file(items), { email: 'fresh@example.com' }, NOW);
    expect(outcome).toBe('created');
    expect(next.items).toHaveLength(MAX_SUBSCRIBERS);
    expect(next.items.some((entry) => entry.email === 'old-off@example.com')).toBe(false);
    expect(next.items.some((entry) => entry.email === 'new-off@example.com')).toBe(true);
    expect(next.items.some((entry) => entry.email === 'fresh@example.com')).toBe(true);
  });

  it('满员且全是 active → 拒收（宁可丢新人也不丢真人），outcome 为 exists', () => {
    const items: SubscriberItem[] = [];
    for (let i = 0; i < MAX_SUBSCRIBERS; i += 1) items.push(item({ email: `u${i}@example.com` }));
    const base = file(items);
    const { file: next, outcome } = addSubscriber(base, { email: 'fresh@example.com' }, NOW);
    expect(outcome).toBe('exists');
    expect(next).toBe(base);
    expect(next.items.some((entry) => entry.email === 'fresh@example.com')).toBe(false);
  });
});

describe('summarize', () => {
  it('统计总数、有效数、退订数与按来源分组（只算 active）', () => {
    const summary = summarize(
      file([
        item({ email: 'a@x.com', source: 'home' }),
        item({ email: 'b@x.com', source: 'home' }),
        item({ email: 'c@x.com', source: 'footer' }),
        item({ email: 'd@x.com', source: 'home', status: 'unsubscribed' }),
      ]),
    );
    expect(summary).toEqual({ total: 4, active: 3, unsubscribed: 1, bySource: { home: 2, footer: 1 } });
  });

  it('空名单全零', () => {
    expect(summarize(emptySubscribers())).toEqual({ total: 0, active: 0, unsubscribed: 0, bySource: {} });
  });
});

describe('toCsv', () => {
  it('带 UTF-8 BOM，表头固定，行数与记录数一致', () => {
    const csv = toCsv(file([item(), item({ email: 'b@example.com', status: 'unsubscribed' })]));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('email,source,status,createdAt,updatedAt');
    expect(csv.trim().split('\r\n')).toHaveLength(3);
  });

  it('字段全部加引号，内部引号成对转义', () => {
    const csv = toCsv(file([item({ source: 'he said "hi"' })]));
    expect(csv).toContain('"he said ""hi"""');
  });

  it('空名单只有表头', () => {
    const rows = toCsv(emptySubscribers()).trim().split('\r\n');
    expect(rows).toHaveLength(1);
  });
});
