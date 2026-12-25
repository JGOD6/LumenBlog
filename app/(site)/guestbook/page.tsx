import type { Metadata } from 'next';
import { Comments } from '@/components/site/Comments';
import { GUESTBOOK_SLUG } from '@/lib/comments';
import { buildMetadata } from '@/lib/seo';
import styles from './guestbook.module.css';

export const metadata: Metadata = buildMetadata({
  title: '留言板',
  description: '不依附任何文章的留言板：想说什么就说什么，提问、纠错、闲聊都行。',
  path: '/guestbook',
});

/**
 * 留言板（FR-405）。
 *
 * 页面本身是静态壳，留言列表由 `<Comments>` 挂载后再拉 —— 和文章页评论区同一条路径。
 * 数据上它只是 `slug = __guestbook__` 的一批评论，所以反垃圾、待审、审核台级联删除
 * 全部照旧生效，不需要第二套逻辑。
 */
export default function GuestbookPage() {
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.kicker}>Guestbook</p>
        <h1 className={styles.title}>留言板</h1>
        <p className={styles.desc}>
          不挂在任何文章底下 —— 提问、纠错、闲话都放这儿。留言和评论共用一套规则：
          提交后要经作者审核才会显示。正文支持 <code>**粗体**</code>、<code>*斜体*</code>、
          <code>`代码`</code> 与 <code>[链接](https://…)</code> 四种写法，其余一律按纯文本显示。
        </p>
      </header>

      <div className={styles.body}>
        <Comments
          slug={GUESTBOOK_SLUG}
          labels={{
            heading: '留言',
            empty: '留言板还是空的。第一句话可以是你。',
            compose: '说点什么',
            placeholder: '想说什么都行：问题、建议、或者只是打个招呼',
            cta: '留言',
            ctaReply: '回复',
            success: '留言已提交，通过审核后就会出现在这里。',
          }}
        />
      </div>
    </div>
  );
}
