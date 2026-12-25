import { getPublishedPosts } from '@/features/posts/service';
import { getSite } from '@/lib/settings';
const site = getSite();
import { escapeHtml } from '@/lib/text';

export const revalidate = 3600;

function escapeXml(value: string): string {
  return escapeHtml(value).replace(/&#39;/g, '&apos;');
}

export async function GET() {
  const posts = getPublishedPosts().slice(0, 30);
  const updated = posts[0] ? new Date(posts[0].publishedAt).toISOString() : new Date().toISOString();

  const entries = posts
    .map((post) => {
      const url = `${site.url}/posts/${post.slug}`;
      return `  <entry>
    <title>${escapeXml(post.title)}</title>
    <link href="${url}" />
    <id>${url}</id>
    <updated>${new Date(post.updatedAt).toISOString()}</updated>
    <published>${new Date(post.publishedAt).toISOString()}</published>
    <summary>${escapeXml(post.summary)}</summary>
    <author><name>${escapeXml(site.author.name)}</name></author>
${post.tags.map((tag) => `    <category term="${escapeXml(tag)}" />`).join('\n')}
  </entry>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(site.title)}</title>
  <subtitle>${escapeXml(site.description)}</subtitle>
  <link href="${site.url}/atom.xml" rel="self" />
  <link href="${site.url}" />
  <id>${site.url}/</id>
  <updated>${updated}</updated>
  <author><name>${escapeXml(site.author.name)}</name></author>
${entries}
</feed>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
