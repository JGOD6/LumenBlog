import type { Metadata } from 'next';
import { requireSessionForPage } from '@/lib/auth';
import { getSite } from '@/lib/settings';
import { exists } from '@/lib/fs-store';
import { SETTINGS_FILE } from '@/lib/settings';
import { SettingsForm } from '@/components/admin/SettingsForm';

export const metadata: Metadata = { title: '设置' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireSessionForPage('/admin/settings');
  const site = getSite();

  return (
    <SettingsForm
      customized={exists(SETTINGS_FILE)}
      initial={{
        name: site.name,
        cnName: site.cnName,
        title: site.title,
        tagline: site.tagline,
        description: site.description,
        url: site.url,
        authorName: site.author.name,
        authorRole: site.author.role,
        authorBio: site.author.bio,
        github: site.social.github,
        email: site.social.email,
        copyright: site.footer.copyright,
        icp: site.footer.icp,
        builtWith: site.footer.builtWith,
      }}
    />
  );
}
