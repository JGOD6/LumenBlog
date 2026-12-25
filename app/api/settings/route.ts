import { fail, ok, readJsonBody, bodyErrorResponse } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { getSite, readSettings, resetSettings, saveSettings, type SaveSettingsInput } from '@/lib/settings';
import { revalidateContent } from '@/lib/admin/revalidate';
import { exists } from '@/lib/fs-store';
import { SETTINGS_FILE } from '@/lib/settings';

/** GET /api/settings —— 当前生效值 + 是否被后台改过 */
export async function GET(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;
  return ok({ site: getSite(), stored: readSettings(), customized: exists(SETTINGS_FILE) });
}

/** PUT /api/settings —— 覆盖保存（空字段即恢复默认） */
export async function PUT(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  try {
    const body = await readJsonBody<SaveSettingsInput>(request);
    saveSettings(body);
    // 站点名/作者/页脚会出现在几乎每个页面，全量失效最省事
    revalidateContent();
    return ok({ site: getSite(), customized: true });
  } catch (error) {
    const handled = bodyErrorResponse(error);
    if (handled) return handled;
    const message = error instanceof Error ? error.message : '保存失败';
    const fields = (error as Error & { fields?: Record<string, string> }).fields;
    console.error('[api/settings] 保存失败：', error);
    return fail('BAD_REQUEST', message, { fields });
  }
}

/** DELETE /api/settings —— 恢复默认（删掉 data/settings.json） */
export async function DELETE(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;
  resetSettings();
  revalidateContent();
  return ok({ site: getSite(), customized: false });
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
