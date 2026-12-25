/**
 * POST /api/subscribe —— 邮件订阅（FR-502）
 *
 * body: { email, source?, website? }
 *
 * 四件事：
 * 1. **限流 3 次 / 10 分钟 / IP**：订阅比评论更容易被脚本批量刷（一个邮箱一行，刷完就占满名单）；
 * 2. **蜜罐**：`website` 有值就当机器人，返回 200 假装成功、不落库 —— 和评论同一条理由，
 *    给机器人明确的 4xx 等于教它换字段；
 * 3. **结果三分支**：新订阅 created / 退订后回来 reactivated / 本来就订着 exists，
 *    三种都返回 200（前端文案不同，但不是错误）；
 * 4. **不存 IP、不发确认信**：本期没有发信通道，收了也只能导出 CSV 自己发。
 *    所以后台与文档都标明"这批人还没确认过"。
 */
import { fail, internal, ok, readJsonBody } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { subscribe, validateEmail } from '@/lib/subscribers';

export const dynamic = 'force-dynamic';

const WRITE_LIMIT = 3;
const WRITE_WINDOW_MS = 10 * 60_000;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  const gate = rateLimit(`subscribe:${ip}`, WRITE_LIMIT, WRITE_WINDOW_MS);
  if (!gate.allowed) {
    return fail('RATE_LIMITED', '试得有点频繁，过几分钟再来', { retryAfterSec: gate.retryAfterSec });
  }

  try {
    const body = await readJsonBody<Record<string, unknown>>(request);

    // 蜜罐：真人看不见这个字段
    if (typeof body.website === 'string' && body.website.trim()) {
      console.warn(`[api/subscribe] 拦截一次提交：honeypot（${ip}）`);
      return ok({ subscribed: true, outcome: 'created' });
    }

    const checked = validateEmail(body.email);
    if (!checked.ok) {
      return fail('BAD_REQUEST', checked.message, { fields: { email: checked.message } });
    }

    const source = typeof body.source === 'string' ? body.source : 'unknown';
    const outcome = await subscribe({ email: checked.value, source });

    return ok({ subscribed: true, outcome, email: checked.value });
  } catch (error) {
    return internal(error);
  }
}
