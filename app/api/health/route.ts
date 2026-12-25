/**
 * GET /api/health —— 部署探活（FR-611 的运维部分）
 *
 * 公开、无鉴权、无 CSRF：探活要能被 uptime 监控、反代健康检查、Docker HEALTHCHECK 直接打。
 * 所以这里返回的**只能是"能不能用"和计数**：不回显数据目录的绝对路径、不回显口令状态、
 * 不回显任何访客信息。部署后拿它当 smoke 的第一条命令：
 *
 *   Invoke-RestMethod http://localhost:3000/api/health
 *
 * `status` 只有两个值：
 *   ok        —— 数据目录可写，站点能正常存评论/订阅/浏览数
 *   degraded  —— 数据目录不可写（多见于容器挂载成只读、磁盘满了、权限不对）
 * 读接口此时仍然可用（内容来自构建期），但写接口会 500 —— 所以 degraded 要报警。
 */
import fs from 'node:fs';
import path from 'node:path';
import { internal, ok } from '@/lib/api';
import { DATA_DIR, writeFileAtomic } from '@/lib/fs-store';
import { countPending, readComments } from '@/lib/comments';
import { readSubscribers, summarize } from '@/lib/subscribers';
import { getPublishedPosts } from '@/features/posts/service';

export const dynamic = 'force-dynamic';

/** 进程启动时间：`process.uptime()` 是进程存活秒数，两者相加才是"何时起来的" */
const STARTED_AT = Date.now();
const BACKUP_DIR = path.join(process.cwd(), 'backups');
const BACKUP_NAME = /^lumen-\d{8}-\d{4}\.zip$/;

function readVersion(): string {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8');
    return String((JSON.parse(raw) as { version?: string }).version ?? '0.0.0');
  } catch {
    // 打包成镜像时 package.json 一定在；读不到只说明工作目录不对，不该让探活挂掉
    return '0.0.0';
  }
}

/** `npm run backup` 产出的 `backups/lumen-YYYYMMDD-HHmm.zip`，按文件名排序即按时间排序 */
function readLastBackupAt(): string | null {
  try {
    const latest = fs
      .readdirSync(BACKUP_DIR)
      .filter((name) => BACKUP_NAME.test(name))
      .sort()
      .at(-1);
    if (!latest) return null;
    return fs.statSync(path.join(BACKUP_DIR, latest)).mtime.toISOString();
  } catch {
    return null;
  }
}

/**
 * 真写一次再删掉 —— 只看 `fs.access(W_OK)` 在容器里会骗人
 * （只读挂载对 root 仍报可写），所以用写探针。文件秒删，不会留垃圾。
 */
function probeWritable(): boolean {
  const probe = path.join(DATA_DIR, '.health-probe');
  try {
    writeFileAtomic(probe, String(Date.now()));
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const dataWritable = probeWritable();
    const posts = getPublishedPosts();
    const subscribers = summarize(readSubscribers());

    return ok({
      status: dataWritable ? 'ok' : 'degraded',
      version: readVersion(),
      uptimeSec: Math.round(process.uptime()),
      startedAt: new Date(STARTED_AT).toISOString(),
      dataWritable,
      // 只说明"用的是默认目录还是外置目录"，不给绝对路径
      dataDir: process.env.LUMEN_DATA_DIR ? 'external' : 'default',
      counts: {
        posts: posts.length,
        pendingComments: countPending(readComments()),
        subscribers: subscribers.active,
      },
      lastBackupAt: readLastBackupAt(),
    });
  } catch (error) {
    return internal(error, '健康检查失败');
  }
}

export const runtime = 'nodejs';
