import type { Metadata } from 'next';
import { requireSessionForPage } from '@/lib/auth';
import { fromNow } from '@/lib/date';
import { readSubscribers, summarize } from '@/lib/subscribers';
import styles from './subscribers.module.css';

export const metadata: Metadata = { title: '订阅者' };
export const dynamic = 'force-dynamic';

const SOURCE_LABEL: Record<string, string> = {
  home: '首页',
  footer: '页脚',
  post: '文章页',
  manual: '手工导入',
  unknown: '未知',
};

/**
 * 订阅者列表（FR-609）。
 *
 * 页面只负责展示与"导出"按钮；CSV 在服务端生成（`/api/admin/subscribers?format=csv`），
 * 所以名单再长也不会被塞进 HTML。
 */
export default async function SubscribersPage() {
  await requireSessionForPage('/admin/subscribers');

  const file = readSubscribers();
  const summary = summarize(file);
  const items = [...file.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>订阅</p>
          <h1 className={styles.title}>订阅者</h1>
          <p className={styles.lead}>
            首页表单收集来的邮箱。<strong>这批人还没有确认过收信意愿</strong> —— 本期没有发信通道，所以没有双确认。
            导出后自己发信时，第一封请写成「确认订阅」并附退订方式。
          </p>
        </div>
        <div className={styles.summary}>
          <span className={styles.summaryNum}>{summary.active}</span>
          <span className={styles.summaryLabel}>个有效订阅</span>
        </div>
      </header>

      <div className={styles.toolbar}>
        <a className="btn" href="/api/admin/subscribers?format=csv" download>
          导出 CSV
        </a>
        <span className={styles.toolbarHint}>
          共 {summary.total} 条记录，其中已退订 {summary.unsubscribed} 条
          {Object.keys(summary.bySource).length > 0
            ? ` · 来源：${Object.entries(summary.bySource)
                .map(([key, count]) => `${SOURCE_LABEL[key] ?? key} ${count}`)
                .join('，')}`
            : ''}
        </span>
      </div>

      {items.length === 0 ? (
        <p className={styles.empty}>
          还没有人订阅。首页底部那个表单提交后会出现在这里。
        </p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">邮箱</th>
                <th scope="col">来源</th>
                <th scope="col">状态</th>
                <th scope="col">订阅时间</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.email}>
                  <td className={styles.email}>{item.email}</td>
                  <td>
                    <span className={styles.source}>{SOURCE_LABEL[item.source] ?? item.source}</span>
                  </td>
                  <td>
                    <span
                      className={`${styles.status} ${
                        item.status === 'active' ? styles.statusActive : styles.statusOff
                      }`}
                    >
                      {item.status === 'active' ? '有效' : '已退订'}
                    </span>
                  </td>
                  <td className={styles.time} title={item.createdAt}>
                    {fromNow(item.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
