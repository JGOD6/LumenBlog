import { getSession, readAdmin } from '@/lib/auth';
import { ok } from '@/lib/api';

/** 当前会话探针：客户端用它判断登录态与拿 csrfToken */
export async function GET() {
  const session = await getSession();
  const admin = readAdmin();
  return ok({
    initialized: admin !== null,
    authenticated: session !== null,
    username: session?.username ?? null,
    csrfToken: session?.csrf ?? null,
    expiresAt: session ? new Date(session.expiresAt).toISOString() : null,
  });
}

export const runtime = 'nodejs';
