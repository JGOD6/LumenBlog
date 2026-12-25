/**
 * 站点设置（M4）
 *
 * 分层：`lib/site.ts` 是**默认值**（写死在代码里，永远可回退），
 * `data/settings.json` 是**覆盖层**（后台改的东西）。读取时后者压前者。
 *
 * 为什么这样做而不是把 site 直接改成异步读库：
 * 站点文案会被 RSC、metadata、RSS、sitemap 反复读取，异步化会波及十几处调用点；
 * 而这里是本机文件读取，同步读 + mtime 缓存已经足够快，改动面小得多。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, readJson, writeFileAtomic } from './fs-store';
import { site as defaults } from './site';

export const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

export interface StoredSettings {
  name?: string;
  cnName?: string;
  title?: string;
  tagline?: string;
  description?: string;
  url?: string;
  author?: { name?: string; role?: string; bio?: string };
  social?: { github?: string; email?: string };
  footer?: { copyright?: string; icp?: string; builtWith?: string };
  updatedAt?: string;
}

export interface SiteView {
  name: string;
  cnName: string;
  title: string;
  tagline: string;
  description: string;
  url: string;
  nav: ReadonlyArray<{ href: string; label: string }>;
  author: { name: string; role: string; bio: string };
  social: { github: string; email: string; rss: string };
  footer: { copyright: string; icp: string; builtWith: string };
}

let cache: { mtimeMs: number; value: StoredSettings } | null = null;

export function readSettings(): StoredSettings {
  try {
    const stat = fs.statSync(SETTINGS_FILE);
    if (cache && cache.mtimeMs === stat.mtimeMs) return cache.value;
    const value = readJson<StoredSettings>(SETTINGS_FILE, {});
    cache = { mtimeMs: stat.mtimeMs, value };
    return value;
  } catch {
    // 文件不存在 = 还没改过任何设置，直接用默认值
    cache = null;
    return {};
  }
}

export function getSite(): SiteView {
  const stored = readSettings();
  const pick = <T extends string>(value: T | undefined, fallback: string): string =>
    typeof value === 'string' && value.trim() ? value.trim() : fallback;

  const name = pick(stored.name, defaults.name);
  const cnName = pick(stored.cnName, defaults.cnName);

  return {
    name,
    cnName,
    title: pick(stored.title, stored.name ? `${name} · ${cnName}` : defaults.title),
    tagline: pick(stored.tagline, defaults.tagline),
    description: pick(stored.description, defaults.description),
    url: pick(stored.url, defaults.url).replace(/\/+$/, ''),
    nav: defaults.nav,
    author: {
      name: pick(stored.author?.name, defaults.author.name),
      role: pick(stored.author?.role, defaults.author.role),
      bio: pick(stored.author?.bio, defaults.author.bio),
    },
    social: {
      github: pick(stored.social?.github, defaults.social.github),
      email: pick(stored.social?.email, defaults.social.email),
      rss: defaults.social.rss,
    },
    footer: {
      copyright: pick(stored.footer?.copyright, defaults.footer.copyright),
      icp: pick(stored.footer?.icp, defaults.footer.icp),
      builtWith: pick(stored.footer?.builtWith, defaults.footer.builtWith),
    },
  };
}

export interface SaveSettingsInput {
  name?: string;
  cnName?: string;
  title?: string;
  tagline?: string;
  description?: string;
  url?: string;
  authorName?: string;
  authorRole?: string;
  authorBio?: string;
  github?: string;
  email?: string;
  copyright?: string;
  icp?: string;
  builtWith?: string;
}

const LIMITS: Array<[keyof SaveSettingsInput, number, string]> = [
  ['name', 32, '站点名'],
  ['cnName', 16, '中文名'],
  ['title', 60, '站点标题'],
  ['tagline', 60, '副标题'],
  ['description', 200, '站点描述'],
  ['authorName', 40, '作者名'],
  ['authorRole', 60, '作者身份'],
  ['authorBio', 200, '作者简介'],
  ['copyright', 100, '版权说明'],
];

export function validateSettings(input: SaveSettingsInput): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const [key, limit, label] of LIMITS) {
    const value = input[key];
    if (typeof value === 'string' && value.length > limit) {
      errors[key] = `${label}不能超过 ${limit} 字`;
    }
  }

  if (input.url && input.url.trim()) {
    const url = input.url.trim();
    if (!/^https?:\/\/[^\s]+$/.test(url)) errors.url = '站点地址要以 http:// 或 https:// 开头';
  }

  if (input.email && input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = '邮箱格式不正确';
  }

  if (input.github && input.github.trim() && !/^https?:\/\/[^\s]+$/.test(input.github.trim())) {
    errors.github = 'GitHub 地址要以 http:// 或 https:// 开头';
  }

  return errors;
}

/**
 * 保存：只写"非空"的字段。清空某个输入框 = 恢复默认值，
 * 这样用户永远有一条退路，不用手工编辑 data/settings.json 才能回到原样。
 */
export function saveSettings(input: SaveSettingsInput): StoredSettings {
  const errors = validateSettings(input);
  if (Object.keys(errors).length > 0) {
    const error = new Error(Object.values(errors)[0]);
    (error as Error & { fields?: Record<string, string> }).fields = errors;
    throw error;
  }

  const next: StoredSettings = {
    name: input.name?.trim() || undefined,
    cnName: input.cnName?.trim() || undefined,
    title: input.title?.trim() || undefined,
    tagline: input.tagline?.trim() || undefined,
    description: input.description?.trim() || undefined,
    url: input.url?.trim().replace(/\/+$/, '') || undefined,
    author: {
      name: input.authorName?.trim() || undefined,
      role: input.authorRole?.trim() || undefined,
      bio: input.authorBio?.trim() || undefined,
    },
    social: {
      github: input.github?.trim() || undefined,
      email: input.email?.trim() || undefined,
    },
    footer: {
      copyright: input.copyright?.trim() || undefined,
      icp: input.icp?.trim() || undefined,
      builtWith: input.builtWith?.trim() || undefined,
    },
    updatedAt: new Date().toISOString(),
  };

  writeFileAtomic(SETTINGS_FILE, `${JSON.stringify(next, null, 2)}\n`);
  cache = null;
  return next;
}

/** 还原成默认值：直接删文件，比写一份"全是空字符串"的配置更干净 */
export function resetSettings(): void {
  try {
    fs.unlinkSync(SETTINGS_FILE);
  } catch {
    /* 本来就不存在 */
  }
  cache = null;
}
