import Link from 'next/link';
import type { Metadata } from 'next';
import { Header } from '@/components/site/Header';
import { Footer } from '@/components/site/Footer';
import { getSite } from '@/lib/settings';
import styles from './not-found.module.css';

export const metadata: Metadata = {
  title: '页面不存在',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  const site = getSite();

  return (
    <>
      <Header config={site} />
      <main id="main" className={styles.wrap}>
        <div className={styles.inner}>
          <p className={styles.code} aria-hidden="true">
            404
          </p>
          <h1 className={styles.title}>这一页好像没写过</h1>
          <p className={styles.desc}>
            可能是链接敲错了，也可能是我把它删了。下面这几条路都通。
          </p>
          <div className={styles.actions}>
            <Link href="/" className="btn btn-primary">
              回首页
            </Link>
            <Link href="/posts" className="btn">
              全部文章
            </Link>
            <Link href="/archive" className="btn">
              归档
            </Link>
          </div>
        </div>
      </main>
      <Footer site={site} />
    </>
  );
}
