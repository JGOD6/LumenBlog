import Link from 'next/link';
import styles from './Pagination.module.css';

interface PaginationProps {
  page: number;
  totalPages: number;
  basePath: string;
  params?: Record<string, string | undefined>;
}

/** 生成 1 … n-1 n n+1 … last 形式的页码窗口 */
function pageWindow(page: number, totalPages: number): Array<number | 'gap'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);

  const pages = new Set<number>([1, totalPages, page, page - 1, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => pages.add(n));
  if (page >= totalPages - 2) [totalPages - 1, totalPages - 2, totalPages - 3].forEach((n) => pages.add(n));

  const sorted = [...pages].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const result: Array<number | 'gap'> = [];
  sorted.forEach((n, index) => {
    const prev = sorted[index - 1];
    if (prev !== undefined && n - prev > 1) result.push('gap');
    result.push(n);
  });
  return result;
}

export function Pagination({ page, totalPages, basePath, params = {} }: PaginationProps) {
  if (totalPages <= 1) return null;

  const buildHref = (target: number) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value) search.set(key, value);
    });
    if (target > 1) search.set('page', String(target));
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  return (
    <nav className={styles.nav} aria-label="分页">
      {page > 1 ? (
        <Link href={buildHref(page - 1)} className={styles.edge} rel="prev">
          ← 上一页
        </Link>
      ) : (
        <span className={`${styles.edge} ${styles.disabled}`} aria-hidden="true">
          ← 上一页
        </span>
      )}

      <ol className={styles.pages}>
        {pageWindow(page, totalPages).map((item, index) =>
          item === 'gap' ? (
            <li key={`gap-${index}`} className={styles.gap} aria-hidden="true">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                href={buildHref(item)}
                className={`${styles.page} ${item === page ? styles.current : ''}`}
                aria-current={item === page ? 'page' : undefined}
                aria-label={`第 ${item} 页`}
              >
                {item}
              </Link>
            </li>
          ),
        )}
      </ol>

      {page < totalPages ? (
        <Link href={buildHref(page + 1)} className={styles.edge} rel="next">
          下一页 →
        </Link>
      ) : (
        <span className={`${styles.edge} ${styles.disabled}`} aria-hidden="true">
          下一页 →
        </span>
      )}
    </nav>
  );
}
