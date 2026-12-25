import { BodyError, bodyErrorResponse, fail, ok, readJsonBody } from '@/lib/api';
import {
  checkPasswordStrength,
  guardApi,
  isSession,
  readAdmin,
  updatePassword,
  verifyPassword,
} from '@/lib/auth';

/** 改密码：要求当前密码，避免会话被劫持后直接把账号锁死 */
export async function POST(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  try {
    const body = await readJsonBody<{ currentPassword?: string; newPassword?: string }>(request);
    const admin = readAdmin();
    if (!admin) return fail('INTERNAL', '管理员记录缺失');

    if (!body.currentPassword || !verifyPassword(body.currentPassword, admin.passwordHash)) {
      throw new BodyError('FORBIDDEN', '当前密码不正确', { currentPassword: '不正确' });
    }

    const next = (body.newPassword ?? '').trim();
    const strength = checkPasswordStrength(next);
    if (strength) throw new BodyError('BAD_REQUEST', strength, { newPassword: strength });
    if (next === body.currentPassword) {
      throw new BodyError('BAD_REQUEST', '新密码不能与当前密码相同', { newPassword: '与当前密码相同' });
    }

    await updatePassword(next);
    return ok({ updated: true });
  } catch (error) {
    return bodyErrorResponse(error) ?? fail('INTERNAL', '改密码失败，请重试');
  }
}

export const runtime = 'nodejs';
