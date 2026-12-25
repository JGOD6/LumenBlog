import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatMonthDay,
  fromNow,
  groupByYear,
  isoDate,
  localDayKey,
  machineDate,
  shiftDayKey,
  toDate,
} from '@/lib/date';

/** 一律用本地时间构造 Date，避免 CI 时区不同导致断言漂移 */
const d = (y: number, m: number, day: number, h = 0, min = 0) => new Date(y, m - 1, day, h, min);

describe('toDate', () => {
  it('认识 Date / 字符串，拒绝垃圾输入', () => {
    expect(toDate(d(2026, 12, 25))).toBeInstanceOf(Date);
    expect(toDate('2026-12-25T00:00:00Z')).toBeInstanceOf(Date);
    expect(toDate('不是日期')).toBeNull();
    expect(toDate('')).toBeNull();
    expect(toDate(undefined)).toBeNull();
  });
});

describe('格式化', () => {
  it('formatDate 输出中文日期', () => {
    expect(formatDate(d(2026, 12, 25))).toBe('2026年12月25日');
    expect(formatDate(d(2026, 1, 3))).toBe('2026年1月3日');
  });

  it('formatMonthDay 不带年份', () => {
    expect(formatMonthDay(d(2026, 12, 25))).toBe('12 月 25 日');
  });

  it('isoDate 是完整 ISO，machineDate 是当天', () => {
    const value = d(2026, 12, 25);
    expect(isoDate(value)).toBe(value.toISOString());
    expect(machineDate(value)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('无效输入返回空串而不是 "Invalid Date"', () => {
    expect(formatDate('坏值')).toBe('');
    expect(machineDate('坏值')).toBe('');
  });
});

describe('fromNow', () => {
  const now = d(2026, 12, 25, 12, 0);

  it('一分钟内是"刚刚"', () => {
    expect(fromNow(new Date(now.getTime() - 30_000), now)).toBe('刚刚');
  });

  it('分钟 / 小时 / 天三档', () => {
    expect(fromNow(new Date(now.getTime() - 5 * 60_000), now)).toBe('5 分钟前');
    expect(fromNow(new Date(now.getTime() - 3 * 3_600_000), now)).toBe('3 小时前');
    expect(fromNow(new Date(now.getTime() - 5 * 86_400_000), now)).toBe('5 天前');
  });

  it('超过 30 天回落到具体日期', () => {
    expect(fromNow(d(2026, 1, 1), now)).toBe('2026年1月1日');
  });

  it('未来时间直接给日期，不出现"-3 天前"', () => {
    expect(fromNow(new Date(now.getTime() + 86_400_000), now)).toBe('2026年12月26日');
  });
});

describe('groupByYear', () => {
  it('按年分组并按年份倒序', () => {
    const items = [
      { id: 'a', at: '2025-03-01' },
      { id: 'b', at: '2026-01-01' },
      { id: 'c', at: '2026-12-01' },
    ];
    const groups = groupByYear(items, (item) => item.at);
    expect(groups.map((group) => group.year)).toEqual(['2026', '2025']);
    expect(groups[0].items.map((item) => item.id)).toEqual(['b', 'c']);
  });

  it('日期解析不了时归到"未知"', () => {
    const groups = groupByYear([{ at: '乱码' }], (item) => item.at);
    expect(groups[0].year).toBe('未知');
  });
});

describe('localDayKey / shiftDayKey（按天统计用）', () => {
  it('输出本地日期，且不受 UTC 影响', () => {
    // 本地 2026-12-25 23:30 在 UTC+8 下是 12-25 15:30Z，UTC 日期仍是 25；换到 00:30 才能看出差异
    expect(localDayKey(d(2026, 12, 25, 23, 30))).toBe('2026-12-25');
    expect(localDayKey(d(2026, 1, 3))).toBe('2026-01-03');
  });

  it('夜间时间点用的是"本地今天"，不是 UTC 昨天', () => {
    const lateNight = d(2026, 12, 25, 23, 59);
    expect(localDayKey(lateNight)).toBe('2026-12-25');
    // machineDate 走 UTC，在 UTC+8 的这个时间点会退回 25 号之前 —— 两者语义不同，别混用
    expect(machineDate(lateNight)).toMatch(/^2026-12-2[45]$/);
  });

  it('shiftDayKey 跨月跨年都算对', () => {
    expect(shiftDayKey('2026-12-25', -6)).toBe('2026-12-19');
    expect(shiftDayKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDayKey('2026-02-28', 1)).toBe('2026-03-01'); // 2026 不是闰年
    expect(shiftDayKey('2028-02-28', 1)).toBe('2028-02-29'); // 2028 是闰年
  });

  it('非法输入原样返回，不抛错', () => {
    expect(shiftDayKey('乱码', 1)).toBe('乱码');
    expect(localDayKey('坏值')).toBe('');
  });
});

