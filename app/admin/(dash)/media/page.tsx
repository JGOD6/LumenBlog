import type { Metadata } from 'next';
import { requireSessionForPage } from '@/lib/auth';
import { MAX_UPLOAD_BYTES, listMedia } from '@/lib/admin/media';
import { MediaManager } from '@/components/admin/MediaManager';
import styles from './media.module.css';

export const metadata: Metadata = { title: '媒体库' };
export const dynamic = 'force-dynamic';

export default async function MediaPage() {
  await requireSessionForPage('/admin/media');
  const items = listMedia(120);
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>媒体库</h1>
          <p className={styles.lead}>
            {items.length} 个文件，共 {(totalBytes / 1024 / 1024).toFixed(2)} MB。文件落在{' '}
            <code>data/uploads/</code>，按上传月份分目录；URL 是长期可用的静态地址。
          </p>
        </div>
      </header>
      <MediaManager initialItems={items} maxBytes={MAX_UPLOAD_BYTES} />
    </div>
  );
}
