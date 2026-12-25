/**
 * 文件存储底座（架构文档 §7「数据层」）
 *
 * 后台的所有写操作都必须经过本文件，原因只有一条：
 * **半写文件比丢数据更糟**。进程在写到一半时被 kill，留下的是能被 `JSON.parse`
 * 报错、且看起来"存在"的文件，下次启动整个后台都读不了它。所以：
 *
 * 1. 写 = 写同目录临时文件 → `rename` 覆盖。同分区 rename 是原子的，
 *    读方看到的要么是旧内容、要么是新内容，不存在中间态；
 * 2. 同一路径的并发写用进程内 Promise 队列串行化，避免两个请求各自
 *    读到旧值再各自写回（last-write-wins 丢更新）；
 * 3. 读 = 解析失败时返回 fallback 并打印，绝不让一个坏文件拖垮整个请求。
 *
 * 局限：队列只在单进程内有效。本项目是单实例部署（见 README「已知边界」）。
 */
import fs from 'node:fs';
import path from 'node:path';

/**
 * 数据目录默认是项目根下的 `data/`。
 * 部署时想把它放到别处（另一块盘、备份卷、容器挂载点），设环境变量
 * `LUMEN_DATA_DIR` 即可，例如 `LUMEN_DATA_DIR=/var/lib/lumen`。
 * 换成绝对路径后 `data/` 里的一切（文章、评论、上传、口令、会话密钥）都跟着走。
 */
export const DATA_DIR = process.env.LUMEN_DATA_DIR
  ? path.resolve(process.env.LUMEN_DATA_DIR)
  : path.join(process.cwd(), 'data');
/**
 * 上传目录刻意**不放在 `public/` 下**。
 *
 * `public/` 的文件清单是 `next build` 时快照进 routes-manifest 的，`next start`
 * 只服务构建时已存在的那些文件 —— 后台在运行期新上传的图片会稳定 404（实测）。
 * 所以文件落在 `data/uploads/`，由 `app/uploads/[...path]/route.ts` 这个
 * Route Handler 读盘返回，URL 依旧是 `/uploads/<月份>/<文件名>`。
 */
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const TRASH_DIR = path.join(DATA_DIR, 'trash');

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/* --------------------------------- 原子写 --------------------------------- */

const queues = new Map<string, Promise<unknown>>();

/** 把同一路径的写操作排成队列（读-改-写不会被交错） */
export function withLock<T>(key: string, task: () => T | Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  // 前一个任务失败也要继续跑下一个，所以 onRejected 同样是 task
  const run = prev.then(task, task);
  // 队列尾吞掉异常，避免一次失败让后续请求全部短路
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return run;
}

function renameWithRetry(from: string, to: string): void {
  // Windows 上杀毒/索引服务偶尔持有句柄，导致 EPERM；重试三次足够
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt === 2 || (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY')) throw error;
    }
  }
}

export function writeFileAtomic(filePath: string, content: string | Buffer): void {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try {
    fs.writeFileSync(tmp, content);
    renameWithRetry(tmp, filePath);
  } catch (error) {
    // 临时文件可能残留，尽量清掉，但不要因为清理失败而掩盖真实错误
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw error;
  }
}

/* --------------------------------- JSON ---------------------------------- */

export function readJson<T>(filePath: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      console.warn(`[fs-store] 读取失败，使用默认值：${path.relative(process.cwd(), filePath)}`, error);
    }
    return fallback;
  }
}

export function writeJson(filePath: string, value: unknown): void {
  writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

/** 读-改-写，整段持锁 */
export function updateJson<T>(filePath: string, fallback: T, mutate: (current: T) => T): Promise<T> {
  return withLock(filePath, () => {
    const next = mutate(readJson(filePath, fallback));
    writeJson(filePath, next);
    return next;
  });
}

export function removeFile(filePath: string): boolean {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch {
    return false;
  }
}

export function exists(filePath: string): boolean {
  try {
    fs.accessSync(filePath);
    return true;
  } catch {
    return false;
  }
}

/** 安全的文件名：只保留字母数字、汉字、`-_.`，其余折叠成单个 `-` */
export function safeFileName(name: string, fallback = 'file'): string {
  const cleaned = name
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}
