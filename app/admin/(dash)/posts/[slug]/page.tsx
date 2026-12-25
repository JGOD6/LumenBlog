import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireSessionForPage } from '@/lib/auth';
import { readForEdit } from '@/lib/admin/content';
import { listMedia } from '@/lib/admin/media';
import { editorOptions } from '@/lib/admin/options';
import { PostEditor } from '@/components/admin/PostEditor';

export const dynamic = 'force-dynamic';

interface EditPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: EditPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = readForEdit(slug);
  return { title: data ? `编辑 · ${data.meta.title}` : '文章不存在' };
}

export default async function EditPostPage({ params }: EditPageProps) {
  const { slug } = await params;
  await requireSessionForPage(`/admin/posts/${encodeURIComponent(slug)}`);

  const data = readForEdit(slug);
  if (!data) notFound();

  const options = editorOptions();
  const media = listMedia(12).map((item) => ({ url: item.url, name: item.name }));

  return (
    <PostEditor
      mode="edit"
      categories={options.categories}
      tags={options.tags}
      seriesList={options.seriesList}
      media={media}
      initial={{
        title: data.meta.title,
        slug: data.meta.slug,
        summary: data.meta.summary,
        content: data.content,
        categories: data.meta.categories,
        tags: data.meta.tags,
        series: data.meta.series ?? '',
        seriesOrder: data.meta.seriesOrder ?? null,
        cover: data.meta.cover ?? '',
        coverAlt: data.meta.coverAlt ?? '',
        status: data.meta.status === 'scheduled' ? 'scheduled' : data.meta.status,
        publishedAt: data.meta.publishedAt,
        featured: data.meta.featured,
        pinned: data.meta.pinned,
      }}
    />
  );
}
