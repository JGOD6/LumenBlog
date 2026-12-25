import { clearSessionCookies } from '@/lib/auth';
import { ok } from '@/lib/api';

/** 登出：清掉签名 Cookie 即可，服务端无状态可清 */
export async function POST() {
  const response = ok({ loggedOut: true });
  clearSessionCookies(response);
  return response;
}

export const runtime = 'nodejs';
