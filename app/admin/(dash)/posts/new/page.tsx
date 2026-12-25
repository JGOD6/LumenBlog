import type { Metadata } from 'next';
import { requireSessionForPage } from '@/lib/auth';
import { listMedia } from '@/lib/admin/media';
import { editorOptions } from '@/lib/admin/options';
import { PostEditor } from '@/components/admin/PostEditor';

export const metadata: Metadata = { title: '新文章' };
export const dynamic = 'force-dynamic';

export default async function NewPostPage() {
  await requireSessionForPage('/admin/posts/new');
  const options = editorOptions();
  const media = listMedia(12).map((item) => ({ url: item.url, name: item.name }));

  return (
    <PostEditor
      mode="create"
      categories={options.categories}
      tags={options.tags}
      seriesList={options.seriesList}
      media={media}
      initial={{
        title: '',
        slug: '',
        summary: '',
        content: '',
        categories: [],
        tags: [],
        series: '',
        seriesOrder: null,
        cover: '',
        coverAlt: '',
        status: 'draft',
        publishedAt: new Date().toISOString(),
        featured: false,
        pinned: false,
      }}
    />
  );
}
