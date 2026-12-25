/**
 * 认证与会话（对齐 docs/04 §0.3）
 *
 * 设计取舍（ADR-009）：**不引入任何鉴权库**，只用 node:crypto。
 * - 口令：scrypt（内存硬，抗 GPU 爆破），每个口令独立 salt；
 * - 会话：无状态签名 Cookie —— `base64url(payload).hmacSHA256(payload)`，
 *   payload 里带过期时间，服务端不存 session 表，重启不丢登录态；
 * - CSRF：双提交 Cookie。签名 Cookie 里同时记录 csrf 值，
 *   写请求必须让 header、Cookie、会话内记录三者一致。
 * - 限流：内存滑动窗口。单实例部署下够用，重启清零（可接受：重启即重置攻击者的失败计数，
 *   但攻击者同样会丢失已猜中的概率，收益远小于复杂度）。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextResponse } from 'next/server';
import { DATA_DIR, exists, ensureDir, readJson, writeFileAtomic, writeJson, withLock } from '@/lib/fs-store';
import { fail } from '@/lib/api';

export const SESSION_COOKIE = 'lumen_sid';
export const CSRF_COOKIE = 'lumen_csrf';
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const SECRET_FILE = path.join(DATA_DIR, '.secret');

const SCRYPT = { N: 16384, r: 8, p: 1, keyLen: 64 };
const SESSION_TTL_SHORT = 12 * 60 * 60; // 12 小时
const SESSION_TTL_LONG = 30 * 24 * 60 * 60; // 30 天

export interface AdminRecord {
  username: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  /**
   * 是否仍在使用模板的默认口令。只在"自动播种"时置 true，
   * 改过一次密码就变 false。后台靠它决定要不要挂那条红色提醒。
   */
  isDefaultPassword?: boolean;
}

/**
 * 模板的默认管理员口令（docs/09 §2）。
 *
 * 为什么默认口令是写死在代码里的：这是一个**教学模板**，clone 下来、
 * `npm run dev`、打开 `/admin`，用这串口令就能进去看后台长什么样，
 * 不需要先走一遍"设置密码"。代价是任何忘了改口令的公开部署都等于没有门锁，
 * 所以：① 首次用默认口令登录后，后台顶部会常驻一条警告；
 * ② 改密码后标记自动清除；③ 想彻底关掉这个行为，设 `LUMEN_DISABLE_DEFAULT_PASSWORD=1`
 * 或直接给 `LUMEN_ADMIN_PASSWORD` 指定自己的初始口令。
 */
export const DEFAULT_ADMIN_PASSWORD = 'lumen-2026';
export const DEFAULT_ADMIN_USERNAME = 'admin';

export interface Session {
  username: string;
  csrf: string;
  issuedAt: number;
  expiresAt: number;
}

/* --------------------------------- 密钥 ---------------------------------- */

function secretKey(): Buffer {
  ensureDir(DATA_DIR);
  if (!exists(SECRET_FILE)) {
    writeFileAtomic(SECRET_FILE, crypto.randomBytes(32).toString('hex'));
  }
  const hex = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  const buf = Buffer.from(hex, 'hex');
  if (buf.length !== 32) throw new Error('data/.secret 损坏：期望 32 字节密钥');
  return buf;
}

/* -------------------------------- 口令哈希 -------------------------------- */

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT.keyLen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('hex'), derived.toString('hex')].join('$');
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltHex, hashHex] = parts;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const derived = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** 口令强度：≥10 位，同时含字母与数字（docs/01 FR-803） */
export function checkPasswordStrength(password: string): string | null {
  if (password.length < 10) return '密码至少 10 位';
  if (!/[A-Za-z]/.test(password)) return '密码需要包含字母';
  if (!/\d/.test(password)) return '密码需要包含数字';
  return null;
}

/* -------------------------------- 管理员 -------------------------------- */

export function readAdmin(): AdminRecord | null {
  const record = readJson<AdminRecord | null>(ADMIN_FILE, null);
  if (!record || !record.passwordHash) return null;
  return record;
}

export function isInitialized(): boolean {
  return readAdmin() !== null;
}

export function createAdmin(
  password: string,
  username = DEFAULT_ADMIN_USERNAME,
  options: { isDefaultPassword?: boolean } = {},
): Promise<AdminRecord> {
  return withLock(ADMIN_FILE, () => {
    if (readAdmin()) throw new Error('管理员已存在，不能重复初始化');
    const now = new Date().toISOString();
    const record: AdminRecord = {
      username,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
      isDefaultPassword: options.isDefaultPassword === true,
    };
    writeJson(ADMIN_FILE, record);
    return record;
  });
}

/**
 * 首次访问时"播种"管理员：`data/admin.json` 不存在就用默认口令建一个。
 *
 * 三档优先级：
 * 1. 已经存在 → 原样返回，不动它；
 * 2. `LUMEN_DISABLE_DEFAULT_PASSWORD=1` → 返回 null，登录接口会提示"请先初始化"
 *    （想保留"自己设第一个密码"的流程就走这条）；
 * 3. `LUMEN_ADMIN_PASSWORD` 有值 → 用它当初始密码，且**不**标记为默认口令；
 *    否则用 `DEFAULT_ADMIN_PASSWORD`，并打上标记，让后台挂警告。
 */
export async function ensureAdminSeeded(): Promise<AdminRecord | null> {
  const existing = readAdmin();
  if (existing) return existing;
  if (process.env.LUMEN_DISABLE_DEFAULT_PASSWORD === '1') return null;

  const fromEnv = process.env.LUMEN_ADMIN_PASSWORD?.trim();
  const password = fromEnv || DEFAULT_ADMIN_PASSWORD;
  try {
    return await createAdmin(password, DEFAULT_ADMIN_USERNAME, { isDefaultPassword: !fromEnv });
  } catch {
    // 并发下另一个请求刚建好，读它就行；读不到才认为是真失败
    return readAdmin();
  }
}

/** 后台用来决定要不要显示"还在用默认密码"的警告 */
export function usingDefaultPassword(): boolean {
  return readAdmin()?.isDefaultPassword === true;
}

export function updatePassword(password: string): Promise<void> {
  return withLock(ADMIN_FILE, () => {
    const current = readAdmin();
    if (!current) throw new Error('管理员不存在');
    writeJson(ADMIN_FILE, {
      ...current,
      passwordHash: hashPassword(password),
      updatedAt: new Date().toISOString(),
      isDefaultPassword: false,
    });
  });
}

/* -------------------------------- 会话签名 -------------------------------- */

function sign(payload: string): string {
  return crypto.createHmac('sha256', secretKey()).update(payload).digest('base64url');
}

function encodeSession(session: Session): string {
  const payload = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(token: string | undefined): Session | null {
  if (!token) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(payload);
  // 长度不等时 timingSafeEqual 会抛，所以先比长度
  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Session;
    if (!parsed?.expiresAt || parsed.expiresAt < Date.now()) return null;
    if (typeof parsed.csrf !== 'string' || parsed.csrf.length < 16) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface IssuedSession {
  session: Session;
  token: string;
  maxAge: number;
}

export function issueSession(username: string, remember: boolean): IssuedSession {
  const ttl = remember ? SESSION_TTL_LONG : SESSION_TTL_SHORT;
  const now = Date.now();
  const session: Session = {
    username,
    csrf: crypto.randomBytes(18).toString('base64url'),
    issuedAt: now,
    expiresAt: now + ttl * 1000,
  };
  return { session, token: encodeSession(session), maxAge: ttl };
}

/* -------------------------------- 登录限流 -------------------------------- */

interface Attempt {
  fails: number;
  windowStart: number;
  lockedUntil: number;
}

const FAIL_WINDOW_MS = 10 * 60 * 1000;
const FAIL_LIMIT = 5;
const LOCK_MS = 5 * 60 * 1000;
const attempts = new Map<string, Attempt>();

export function rateLimitStatus(key: string): { blocked: boolean; retryAfterSec: number } {
  const record = attempts.get(key);
  if (!record) return { blocked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (record.lockedUntil > now) {
    return { blocked: true, retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailure(key: string): { blocked: boolean; retryAfterSec: number; remaining: number } {
  const now = Date.now();
  const record = attempts.get(key) ?? { fails: 0, windowStart: now, lockedUntil: 0 };
  if (now - record.windowStart > FAIL_WINDOW_MS) {
    record.fails = 0;
    record.windowStart = now;
  }
  record.fails += 1;
  if (record.fails >= FAIL_LIMIT) {
    record.lockedUntil = now + LOCK_MS;
    record.fails = 0;
    record.windowStart = now;
    attempts.set(key, record);
    return { blocked: true, retryAfterSec: Math.ceil(LOCK_MS / 1000), remaining: 0 };
  }
  attempts.set(key, record);
  return { blocked: false, retryAfterSec: 0, remaining: FAIL_LIMIT - record.fails };
}

export function recordSuccess(key: string): void {
  attempts.delete(key);
}

/** 从请求里取客户端标识：本地部署没有可信代理，X-Forwarded-For 只当参考 */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
  return `login:${ip}`;
}

/* --------------------------------- 守卫 ---------------------------------- */

/** 本地部署常跑 http，secure Cookie 在 http 下会被浏览器直接丢弃，所以按协议判断 */
function cookieSecure(): boolean {
  const url = process.env.NEXT_PUBLIC_SITE_URL ?? '';
  return process.env.NODE_ENV === 'production' && url.startsWith('https');
}

export function applySessionCookies(response: NextResponse, issued: IssuedSession): void {
  const secure = cookieSecure();
  response.cookies.set(SESSION_COOKIE, issued.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: issued.maxAge,
  });
  // CSRF token 必须能被 JS 读到（双提交模式），所以不设 HttpOnly
  response.cookies.set(CSRF_COOKIE, issued.session.csrf, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: issued.maxAge,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  response.cookies.set(CSRF_COOKIE, '', { httpOnly: false, sameSite: 'lax', path: '/', maxAge: 0 });
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE)?.value);
}

/** 页面守卫：未登录直接跳登录页，并带上回跳地址 */
export async function requireSessionForPage(nextPath: string): Promise<Session> {
  const session = await getSession();
  if (!session) {
    redirect(`/admin/login?next=${encodeURIComponent(nextPath)}`);
  }
  return session;
}

/**
 * 接口守卫：返回 Response 表示拦截（调用方直接 return），返回 Session 表示通过。
 * 写方法额外校验 CSRF 三处一致（header / cookie / 会话内记录）。
 */
export async function guardApi(request: Request): Promise<Response | Session> {
  const session = await getSession();
  if (!session) return fail('UNAUTHORIZED', '请先登录');

  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    const header = request.headers.get('x-csrf-token');
    const store = await cookies();
    const cookieValue = store.get(CSRF_COOKIE)?.value;
    if (!header || !cookieValue || header !== cookieValue || header !== session.csrf) {
      return fail('FORBIDDEN', 'CSRF 校验失败，请刷新页面后重试');
    }
  }
  return session;
}

export function isSession(value: Response | Session): value is Session {
  return !(value instanceof Response);
}
