/** 日期展示统一出入口：全站不允许各页面自己拼日期字符串。 */

const ZH_MONTHS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];

export function toDate(value: string | Date | undefined | null): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 2026年12月23日 */
export function formatDate(value: string | Date): string {
  const date = toDate(value);
  if (!date) return '';
  return `${date.getFullYear()}年${ZH_MONTHS[date.getMonth()]}月${date.getDate()}日`;
}

/** 2026-12-23（用于 <time datetime> 与 RSS） */
export function isoDate(value: string | Date): string {
  const date = toDate(value);
  return date ? date.toISOString() : '';
}

/** 12 月 23 日 */
export function formatMonthDay(value: string | Date): string {
  const date = toDate(value);
  if (!date) return '';
  return `${ZH_MONTHS[date.getMonth()]} 月 ${date.getDate()} 日`;
}

/** 相对时间：刚刚 / 3 小时前 / 5 天前 / 具体日期 */
export function fromNow(value: string | Date, now = new Date()): string {
  const date = toDate(value);
  if (!date) return '';
  const diff = now.getTime() - date.getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < 0) return formatDate(date);
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`;
  return formatDate(date);
}

/** 按年分组（归档页用） */
export function groupByYear<T>(items: T[], getDate: (item: T) => string | Date): Array<{ year: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const date = toDate(getDate(item));
    const year = date ? String(date.getFullYear()) : '未知';
    const list = map.get(year) ?? [];
    list.push(item);
    map.set(year, list);
  }
  return [...map.entries()]
    .map(([year, list]) => ({ year, items: list }))
    .sort((a, b) => (a.year < b.year ? 1 : -1));
}

/** 给 <time> 用的机器可读格式 */
export function machineDate(value: string | Date): string {
  const date = toDate(value);
  return date ? date.toISOString().slice(0, 10) : '';
}

/**
 * **本地**日期键 `YYYY-MM-DD`。
 *
 * 与 `machineDate` 的区别是它按本地时区算：`machineDate` 走 `toISOString()`，
 * UTC+8 的晚上 8 点之后会退回前一天。展示与统计用途不同，别混用：
 * - `<time datetime>`、RSS、Sitemap → `machineDate`（要 UTC，机器读）
 * - 按天统计（浏览量/UV）、按天分组 → `localDayKey`（要"用户眼里的今天"）
 */
export function localDayKey(value: string | Date = new Date()): string {
  const date = toDate(value);
  if (!date) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 在日期键上加减天数（返回新的本地日期键） */
export function shiftDayKey(day: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  date.setDate(date.getDate() + delta);
  return localDayKey(date);
}

