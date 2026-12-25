/**
 * 认证与"模板默认口令播种"（lib/auth.ts）
 *
 * 这一层以前没有单测，因为所有函数都要落盘到项目根的 `data/`，直接在测试里跑会把
 * 真实的管理员文件覆盖掉。模板化时给 `lib/fs-store` 加了 `LUMEN_DATA_DIR`，
 * 于是测试只要在动态 import 之前把它指到临时目录，就能在隔离的沙箱里跑完整流程。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// 这些函数是 Next 运行时专有的，单测里只需要它们不炸
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock('next/navigation', () => ({
  redirect: () => {
    throw new Error('redirect');
  },
}));

type AuthModule = typeof import('@/lib/auth');

let auth: AuthModule;
let dataDir: string;

function adminFile(): string {
  return path.join(dataDir, 'admin.json');
}

function removeAdmin(): void {
  try {
    fs.unlinkSync(adminFile());
  } catch {
    /* 本来就不存在 */
  }
}

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-auth-'));
  process.env.LUMEN_DATA_DIR = dataDir;
  // env 必须在动态 import 之前设好：DATA_DIR 是模块顶层算出来的常量
  auth = await import('@/lib/auth');
});

afterAll(() => {
  removeAdmin();
  fs.rmSync(dataDir, { recursive: true, force: true });
  delete process.env.LUMEN_DATA_DIR;
  delete process.env.LUMEN_ADMIN_PASSWORD;
  delete process.env.LUMEN_DISABLE_DEFAULT_PASSWORD;
});

describe('口令强度（docs/01 FR-803）', () => {
  it('至少 10 位', () => {
    expect(auth.checkPasswordStrength('a1b2c3d4e')).toBe('密码至少 10 位');
  });

  it('必须含字母', () => {
    expect(auth.checkPasswordStrength('1234567890')).toBe('密码需要包含字母');
  });

  it('必须含数字', () => {
    expect(auth.checkPasswordStrength('abcdefghij')).toBe('密码需要包含数字');
  });

  it('模板默认口令本身是合规的', () => {
    expect(auth.DEFAULT_ADMIN_PASSWORD.length).toBeGreaterThanOrEqual(10);
    expect(auth.checkPasswordStrength(auth.DEFAULT_ADMIN_PASSWORD)).toBeNull();
  });
});

describe('scrypt 哈希', () => {
  it('同一口令每次哈希都不同（独立 salt），但都能验过', () => {
    const a = auth.hashPassword('correct-horse-2026');
    const b = auth.hashPassword('correct-horse-2026');
    expect(a).not.toBe(b);
    expect(auth.verifyPassword('correct-horse-2026', a)).toBe(true);
    expect(auth.verifyPassword('correct-horse-2026', b)).toBe(true);
  });

  it('错口令与坏记录都返回 false', () => {
    const hash = auth.hashPassword('correct-horse-2026');
    expect(auth.verifyPassword('wrong-horse-2026', hash)).toBe(false);
    expect(auth.verifyPassword('correct-horse-2026', 'not-a-hash')).toBe(false);
    expect(auth.verifyPassword('correct-horse-2026', 'bcrypt$x$y$z$a$b')).toBe(false);
  });
});

describe('默认口令播种（ensureAdminSeeded）', () => {
  beforeAll(() => {
    removeAdmin();
  });

  it('没有 admin.json 时先返回 null 状态', () => {
    expect(auth.readAdmin()).toBeNull();
    expect(auth.isInitialized()).toBe(false);
  });

  it('有 LUMEN_ADMIN_PASSWORD 时用它播种，且不打默认标记', async () => {
    process.env.LUMEN_ADMIN_PASSWORD = 'from-env-2026';
    const record = await auth.ensureAdminSeeded();
    expect(record).not.toBeNull();
    expect(record?.isDefaultPassword).toBe(false);
    expect(auth.verifyPassword('from-env-2026', record!.passwordHash)).toBe(true);
    expect(auth.usingDefaultPassword()).toBe(false);
  });

  it('没有环境变量时用模板默认口令，并打上默认标记', async () => {
    removeAdmin();
    delete process.env.LUMEN_ADMIN_PASSWORD;

    const record = await auth.ensureAdminSeeded();
    expect(record?.username).toBe('admin');
    expect(record?.isDefaultPassword).toBe(true);
    expect(auth.verifyPassword(auth.DEFAULT_ADMIN_PASSWORD, record!.passwordHash)).toBe(true);
    expect(auth.usingDefaultPassword()).toBe(true);
  });

  it('已存在管理员时不再覆盖（口令与时间戳都不动）', async () => {
    const first = auth.readAdmin()!;
    const again = await auth.ensureAdminSeeded();
    expect(again?.createdAt).toBe(first.createdAt);
    expect(again?.passwordHash).toBe(first.passwordHash);
  });

  it('改密码后默认标记清除，旧口令失效', async () => {
    await auth.updatePassword('my-new-pass-2026');
    const record = auth.readAdmin()!;
    expect(record.isDefaultPassword).toBe(false);
    expect(auth.usingDefaultPassword()).toBe(false);
    expect(auth.verifyPassword('my-new-pass-2026', record.passwordHash)).toBe(true);
    expect(auth.verifyPassword(auth.DEFAULT_ADMIN_PASSWORD, record.passwordHash)).toBe(false);
  });

  it('LUMEN_DISABLE_DEFAULT_PASSWORD=1 时不播种，交回"首次自己设密码"', async () => {
    removeAdmin();
    process.env.LUMEN_DISABLE_DEFAULT_PASSWORD = '1';

    const record = await auth.ensureAdminSeeded();
    expect(record).toBeNull();
    expect(auth.readAdmin()).toBeNull();
  });
});
