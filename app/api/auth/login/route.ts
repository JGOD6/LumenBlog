import { BodyError, bodyErrorResponse, fail, ok, readJsonBody } from '@/lib/api';
import {
  applySessionCookies,
  clientKey,
  ensureAdminSeeded,
  issueSession,
  rateLimitStatus,
  recordFailure,
  recordSuccess,
  verifyPassword,
} from '@/lib/auth';

/**
 * 登录。失败路径的三条规则：
 * 1. 「未初始化」和「密码错」的提示必须区分开，否则首启用户会以为是自己记错了密码；
 * 2. 用户不存在与密码错误返回同一句文案，不给撞库者探路的信息；
 * 3. 失败计数按 IP 计，锁定时返回 429 + Retry-After（docs/04 §0.3）。
 *
 * 模板化之后多了一步：`data/admin.json` 不存在时会先用默认口令播种（docs/09 §2），
 * 所以新 clone 的实例第一次登录输的就是 README 里那串默认密码。
 */
export async function POST(request: Request) {
  try {
    const admin = await ensureAdminSeeded();
    if (!admin) {
      return fail('CONFLICT', '还没有设置管理密码，请先完成初始化');
    }

    const key = clientKey(request);
    const limit = rateLimitStatus(key);
    if (limit.blocked) {
      return fail('RATE_LIMITED', `尝试过于频繁，请 ${limit.retryAfterSec} 秒后再试`, {
        retryAfterSec: limit.retryAfterSec,
      });
    }

    const body = await readJsonBody<{ password?: string; remember?: boolean }>(request);
    const password = body.password ?? '';
    if (!password) throw new BodyError('BAD_REQUEST', '请输入密码', { password: '必填' });

    if (!verifyPassword(password, admin.passwordHash)) {
      const after = recordFailure(key);
      if (after.blocked) {
        return fail('RATE_LIMITED', `密码连续错误，已锁定 ${after.retryAfterSec} 秒`, {
          retryAfterSec: after.retryAfterSec,
        });
      }
      return fail('UNAUTHORIZED', `密码不正确，还可再试 ${after.remaining} 次`);
    }

    recordSuccess(key);
    const issued = issueSession(admin.username, body.remember === true);
    const response = ok({ authenticated: true, username: admin.username });
    applySessionCookies(response, issued);
    return response;
  } catch (error) {
    return bodyErrorResponse(error) ?? fail('INTERNAL', '登录失败，请重试');
  }
}

export const runtime = 'nodejs';
