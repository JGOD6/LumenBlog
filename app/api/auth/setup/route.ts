import { BodyError, bodyErrorResponse, fail, ok, readJsonBody } from '@/lib/api';
import {
  applySessionCookies,
  clientKey,
  createAdmin,
  checkPasswordStrength,
  getSession,
  isInitialized,
  issueSession,
  rateLimitStatus,
  recordSuccess,
  readAdmin,
} from '@/lib/auth';

/**
 * 首启引导：只有"还没有管理员"时才允许调用。
 * 一旦 data/admin.json 存在，本接口永远返回 409 —— 否则它就是一个人人可改密码的后门。
 */
export async function POST(request: Request) {
  try {
    if (isInitialized()) {
      return fail('CONFLICT', '管理员已初始化，请直接登录');
    }

    const key = clientKey(request);
    const limit = rateLimitStatus(key);
    if (limit.blocked) {
      return fail('RATE_LIMITED', `尝试过于频繁，请 ${limit.retryAfterSec} 秒后再试`, {
        retryAfterSec: limit.retryAfterSec,
      });
    }

    const body = await readJsonBody<{ password?: string; username?: string }>(request);
    const password = (body.password ?? '').trim();
    const strength = checkPasswordStrength(password);
    if (strength) throw new BodyError('BAD_REQUEST', strength, { password: strength });

    const record = await createAdmin(password, body.username?.trim() || 'admin');
    recordSuccess(key);

    const issued = issueSession(record.username, true);
    const response = ok({ initialized: true, authenticated: true, username: record.username });
    applySessionCookies(response, issued);
    return response;
  } catch (error) {
    return bodyErrorResponse(error) ?? fail('INTERNAL', '初始化失败，请重试');
  }
}

/** 登录页用它决定展示"设置密码"还是"输入密码" */
export async function GET() {
  const session = await getSession();
  const admin = readAdmin();
  return ok({
    initialized: admin !== null,
    authenticated: session !== null,
    username: session?.username ?? admin?.username ?? null,
    csrfToken: session?.csrf ?? null,
  });
}

export const runtime = 'nodejs';
