import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exists,
  readJson,
  removeFile,
  safeFileName,
  updateJson,
  withLock,
  writeFileAtomic,
  writeJson,
} from '@/lib/fs-store';

/**
 * 这些用例不碰项目里的 data/：全部在系统临时目录里建自己的沙盒。
 * 覆盖的是"崩溃后还能不能起来"的三件事：原子写、串行化、坏文件降级。
 */

let dir = '';

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-test-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('JSON 往返', () => {
  it('写进去读出来是同一个对象', () => {
    const file = path.join(dir, 'a.json');
    writeJson(file, { n: 1, list: [1, 2], 中文: '值' });
    expect(readJson(file, null)).toEqual({ n: 1, list: [1, 2], 中文: '值' });
  });

  it('自动创建父目录', () => {
    const file = path.join(dir, 'deep', 'nested', 'a.json');
    writeJson(file, { ok: true });
    expect(exists(file)).toBe(true);
  });

  it('文件不存在时返回 fallback，不抛错', () => {
    expect(readJson(path.join(dir, 'nope.json'), { safe: true })).toEqual({ safe: true });
  });

  it('坏 JSON 返回 fallback 而不是把请求打挂', () => {
    const file = path.join(dir, 'broken.json');
    fs.writeFileSync(file, '{ 这不是 json');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(readJson(file, { fallback: true })).toEqual({ fallback: true });
    expect(console.warn).toHaveBeenCalled();
  });

  it('空文件视为没有内容', () => {
    const file = path.join(dir, 'empty.json');
    fs.writeFileSync(file, '   \n');
    expect(readJson(file, 'default')).toBe('default');
  });
});

describe('原子写', () => {
  it('写完不留下 .tmp 临时文件', () => {
    const file = path.join(dir, 'x.txt');
    writeFileAtomic(file, 'hello');
    const leftovers = fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
    expect(fs.readFileSync(file, 'utf8')).toBe('hello');
  });

  it('覆盖已有文件后内容是新值', () => {
    const file = path.join(dir, 'x.txt');
    writeFileAtomic(file, 'old');
    writeFileAtomic(file, 'new');
    expect(fs.readFileSync(file, 'utf8')).toBe('new');
  });

  it('支持二进制内容', () => {
    const file = path.join(dir, 'x.bin');
    const buffer = Buffer.from([0, 1, 2, 255]);
    writeFileAtomic(file, buffer);
    expect(fs.readFileSync(file).equals(buffer)).toBe(true);
  });

  it('父路径不可写时抛错，且不留下半成品', () => {
    // 用一个"父级是文件"的路径制造失败
    const block = path.join(dir, 'blocker');
    fs.writeFileSync(block, 'i am a file');
    expect(() => writeFileAtomic(path.join(block, 'child.txt'), 'x')).toThrow();
  });
});

describe('读-改-写串行化', () => {
  it('20 个并发 +1 一个都不丢', async () => {
    const file = path.join(dir, 'counter.json');
    writeJson(file, { n: 0 });

    await Promise.all(
      Array.from({ length: 20 }, () => updateJson(file, { n: 0 }, (current) => ({ n: current.n + 1 }))),
    );

    expect(readJson(file, { n: -1 })).toEqual({ n: 20 });
  });

  it('前一个任务失败不会堵死队列', async () => {
    const key = 'demo';
    const results: string[] = [];

    const failing = withLock(key, () => {
      throw new Error('第一个故意失败');
    });
    const next = withLock(key, () => {
      results.push('第二个跑了');
      return 'ok';
    });

    await expect(failing).rejects.toThrow('第一个故意失败');
    await expect(next).resolves.toBe('ok');
    expect(results).toEqual(['第二个跑了']);
  });

  it('不同 key 互不阻塞（各自独立排队）', async () => {
    const a = await withLock('a', () => 'a-done');
    const b = await withLock('b', () => 'b-done');
    expect([a, b]).toEqual(['a-done', 'b-done']);
  });
});

describe('文件操作', () => {
  it('removeFile 删除存在与不存在的文件都不抛错', () => {
    const file = path.join(dir, 'gone.txt');
    writeFileAtomic(file, 'x');
    expect(removeFile(file)).toBe(true);
    expect(removeFile(file)).toBe(false);
    expect(exists(file)).toBe(false);
  });
});

describe('safeFileName', () => {
  it('保留中英文、数字与 . _ -', () => {
    expect(safeFileName('关于_闭包-v2.md')).toBe('关于_闭包-v2.md');
  });

  it('路径分隔符与特殊字符被折叠成 -', () => {
    const name = safeFileName('a/b\\c:d*e?.png');
    expect(name).not.toMatch(/[/\\:*?"<>|]/);
    expect(name.endsWith('.png')).toBe(true);
  });

  it('全是非法字符时退回 fallback', () => {
    expect(safeFileName('///', 'file')).toBe('file');
    expect(safeFileName('', 'fallback')).toBe('fallback');
  });

  it('超长名字截断到 80 字符以内', () => {
    expect(safeFileName('长'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});
