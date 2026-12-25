import type { Metadata } from 'next';
import styles from './offline.module.css';

/**
 * 离线兜底页（FR-703）。
 *
 * 由 Service Worker 在 `install` 时预缓存成静态 HTML。约束很硬：
 * **这一页不能依赖任何客户端 JS chunk** —— 断网时外链脚本同样拉不到。
 * 所以这里只用链接和文字，没有任何交互组件。
 */
export const metadata: Metadata = {
  title: '离线',
  description: '当前没有网络连接。',
  // 离线页不该被搜索引擎收录：它没有独立内容，收录了只会变成一条空结果。
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <div className={`container ${styles.page}`}>
      <p className={styles.kicker}>Offline</p>
      <h1 className={styles.title}>现在没有网络</h1>
      <p className={styles.desc}>
        这一页是从本地缓存里拿出来的。<strong>之前读过</strong>的文章还能打开，其它页面要等网络回来。
      </p>

      <ul className={styles.list}>
        <li>
          <strong>想接着读刚才那篇</strong>
          <span>用浏览器或手机的「后退」，缓存的正文还在。</span>
        </li>
        <li>
          <strong>想看新内容</strong>
          <span>网络恢复后刷新这一页即可；也可以直接走 RSS，不依赖本站在线状态。</span>
        </li>
        <li>
          <strong>想留言或订阅</strong>
          <span>写操作必须联网，断网时提交会失败 —— 这是故意的，不排队重发。</span>
        </li>
      </ul>

      <div className={styles.actions}>
        {/*
          这里**故意**用 <a> 而不是 next/link：离线时 Link 会先发一个 RSC 请求，
          而 SW 按设计不缓存 RSC（缓存了会让 App Router 拿到 HTML），失败后才退回整页跳转 ——
          多一次必然失败的往返。原生 <a> 直接走 HTML 请求，命中 SW 的页面缓存。
        */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className={styles.primary} href="/">
          回首页
        </a>
        <a className={styles.ghost} href="/rss.xml">
          RSS 订阅
        </a>
      </div>
    </div>
  );
}
