/**
 * 骨架屏积木：全部是服务端组件，不往客户端送一行 JS。
 * 尺寸用内联 style 表达（宽高随场景变），底色与流光动画来自 globals.css 的 `.skeleton`。
 */

function Bar({ w = '100%', h = 12, r }: { w?: string | number; h?: number; r?: number }) {
  return <span className="skeleton" style={{ display: 'block', width: w, height: h, borderRadius: r }} />;
}

/** 段落后的一组文字条：模拟真实行宽，最后一行短一点 */
function Lines({ count = 3, h = 12, gap = 10 }: { count?: number; h?: number; gap?: number }) {
  const widths = ['100%', '96%', '92%', '88%', '94%', '90%'];
  return (
    <span style={{ display: 'grid', gap }}>
      {Array.from({ length: count }, (_, i) => (
        <Bar key={i} w={i === count - 1 ? '62%' : widths[i % widths.length]} h={h} />
      ))}
    </span>
  );
}

/** 列表页：标题 + 工具栏 + 双列卡片 */
export function ListSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="container" style={{ paddingBlock: 'var(--sp-12)' }} aria-busy="true">
      <span className="skeleton" style={{ display: 'block', width: 88, height: 10, marginBottom: 18 }} />
      <span className="skeleton" style={{ display: 'block', width: '38%', height: 34, marginBottom: 14 }} />
      <Bar w="56%" h={13} />
      <div style={{ display: 'flex', gap: 10, marginBlock: 26, flexWrap: 'wrap' }}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="skeleton" style={{ display: 'block', width: 68, height: 26, borderRadius: 999 }} />
        ))}
      </div>
      <div style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="card" style={{ padding: 20, display: 'grid', gap: 14 }}>
            <span className="skeleton" style={{ display: 'block', height: 132, borderRadius: 'var(--r-md)' }} />
            <Bar w="70%" h={18} />
            <Lines count={2} />
            <Bar w="40%" h={10} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 文章页：标题 + 元信息 + 正文段落 + 右侧目录
 *
 * 注意：目前**故意不被任何 loading.tsx 引用**。
 * 一旦放在 `app/(site)/posts/[slug]/loading.tsx`，这个 Suspense 边界会让
 * 页面 shell 提前以 200 发出，notFound() 再也改不回 404（soft 404）。
 * 文章页是 SSG，导航本身足够快，不需要骨架屏。详见 docs/06「已知坑」。
 */
export function ArticleSkeleton() {
  return (
    <div className="container skel-article" style={{ paddingBlock: 'var(--sp-12)' }} aria-busy="true">
      <div style={{ display: 'grid', gap: 18, maxWidth: 720 }}>
        <span className="skeleton" style={{ display: 'block', width: 120, height: 10 }} />
        <span className="skeleton" style={{ display: 'block', width: '86%', height: 40 }} />
        <span className="skeleton" style={{ display: 'block', width: '54%', height: 40 }} />
        <Bar w="46%" h={12} />
        <span className="skeleton" style={{ display: 'block', height: 220, borderRadius: 'var(--r-lg)', marginBlock: 8 }} />
        <Lines count={5} h={13} gap={12} />
        <Bar w="34%" h={22} />
        <Lines count={4} h={13} gap={12} />
        <Bar w="28%" h={22} />
        <Lines count={3} h={13} gap={12} />
      </div>
      <div style={{ display: 'grid', gap: 12, position: 'sticky', top: 96 }}>
        <span className="skeleton" style={{ display: 'block', width: 56, height: 10 }} />
        {['88%', '72%', '80%', '64%', '76%'].map((w, i) => (
          <Bar key={i} w={w} h={11} />
        ))}
      </div>
    </div>
  );
}

/** 搜索页：大输入框 + 结果行 */
export function SearchSkeleton() {
  return (
    <div className="container" style={{ paddingBlock: 'var(--sp-12)', maxWidth: 860 }} aria-busy="true">
      <span className="skeleton" style={{ display: 'block', width: 96, height: 10, marginBottom: 16 }} />
      <span className="skeleton" style={{ display: 'block', width: '52%', height: 32, marginBottom: 22 }} />
      <span className="skeleton" style={{ display: 'block', height: 54, borderRadius: 'var(--r-lg)' }} />
      <div style={{ display: 'grid', gap: 22, marginTop: 32 }}>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} style={{ display: 'grid', gap: 10 }}>
            <Bar w="44%" h={18} />
            <Lines count={2} h={11} gap={8} />
          </div>
        ))}
      </div>
    </div>
  );
}
