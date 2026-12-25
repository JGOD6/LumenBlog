import { describe, expect, it } from 'vitest';
import {
  GUESTBOOK_SLUG,
  addComment,
  avatarHue,
  buildTree,
  checkSpam,
  countComments,
  countPending,
  emptyComments,
  isGuestbook,
  listBySlug,
  getCommentTree,
  isDuplicate,
  renderCommentHtml,
  reviewComments,
  reviewWithCascade,
  validateComment,
  type CommentItem,
} from '@/lib/comments';

function item(overrides: Partial<CommentItem> = {}): CommentItem {
  return {
    id: 'c_1',
    slug: 'demo',
    parentId: null,
    nickname: '小林',
    content: '写得好',
    createdAt: '2026-12-25T10:00:00.000Z',
    status: 'approved',
    visitorId: 'v1',
    ...overrides,
  };
}

describe('renderCommentHtml（安全边界）', () => {
  it('裸 HTML 一律转义成文本', () => {
    expect(renderCommentHtml('<script>alert(1)</script>')).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt;',
    );
  });

  it('带事件属性的 img 不会活下来', () => {
    const html = renderCommentHtml('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('javascript: 链接不生成 a 标签，只保留文字', () => {
    const html = renderCommentHtml('[点我](javascript:alert(1))');
    expect(html).not.toContain('<a ');
    expect(html).toContain('[点我](javascript:alert(1))');
  });

  it('data: 链接同样被拒', () => {
    expect(renderCommentHtml('[x](data:text/html;base64,PHN2Zz4=)')).not.toContain('<a ');
  });

  it('https 链接生成带 rel 的 a 标签', () => {
    const html = renderCommentHtml('见 [文档](https://example.com/a?b=1)');
    expect(html).toContain('<a href="https://example.com/a?b=1"');
    expect(html).toContain('rel="nofollow ugc noopener noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it('URL 里的引号无法突破属性（不生成链接）', () => {
    const html = renderCommentHtml('[x](https://a.com/"onmouseover="alert(1))');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('onmouseover="alert');
  });

  it('支持粗体、斜体、行内代码', () => {
    expect(renderCommentHtml('**粗** 与 *斜* 与 `code`')).toBe(
      '<strong>粗</strong> 与 <em>斜</em> 与 <code>code</code>',
    );
  });

  it('行内代码内部不再解析语法', () => {
    expect(renderCommentHtml('`**not bold**`')).toBe('<code>**not bold**</code>');
  });

  it('换行变 br，连续空行折叠', () => {
    expect(renderCommentHtml('a\n\n\nb')).toBe('a<br />b');
  });

  it('用户伪造占位符不会注入内容', () => {
    expect(renderCommentHtml('a\u00000\u0000b')).toBe('a0b');
  });
});

describe('validateComment', () => {
  it('空昵称被拒', () => {
    const result = validateComment({ nickname: '  ', content: '内容' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.field).toBe('nickname');
  });

  it('昵称超长被拒', () => {
    const result = validateComment({ nickname: 'a'.repeat(21), content: '内容' });
    expect(result.ok).toBe(false);
  });

  it('正文太短被拒、太长被拒', () => {
    expect(validateComment({ nickname: 'n', content: ' ' }).ok).toBe(false);
    expect(validateComment({ nickname: 'n', content: 'a'.repeat(1001) }).ok).toBe(false);
  });

  it('正常输入返回 trim 后的值', () => {
    const result = validateComment({ nickname: '  小林 ', content: '  写得清楚  ' });
    expect(result).toEqual({ ok: true, value: { nickname: '小林', content: '写得清楚' } });
  });

  it('昵称里的换行被拒（防视觉欺骗）', () => {
    expect(validateComment({ nickname: '林\n某人', content: '内容' }).ok).toBe(false);
  });
});

describe('checkSpam', () => {
  const base = { content: '正常讨论', renderedAt: Date.now() - 10_000, now: Date.now() };

  it('蜜罐有值即拦', () => {
    expect(checkSpam({ ...base, website: 'http://spam.example' })).toEqual({
      blocked: true,
      reason: 'honeypot',
    });
  });

  it('提交太快判机器人', () => {
    const now = Date.now();
    expect(checkSpam({ content: 'x', renderedAt: now - 500, now })).toEqual({
      blocked: true,
      reason: 'too-fast',
    });
  });

  it('缺 renderedAt 也判机器人', () => {
    expect(checkSpam({ content: 'x', now: Date.now() }).blocked).toBe(true);
  });

  it('客户端时间比服务器晚太多也可疑', () => {
    const now = Date.now();
    expect(checkSpam({ content: 'x', renderedAt: now + 10 * 60_000, now }).blocked).toBe(true);
  });

  it('三个以上外链被拦，且给人话理由（真人也可能踩到）', () => {
    const content = 'https://a.com https://b.com https://c.com';
    const verdict = checkSpam({ ...base, content });
    expect(verdict).toMatchObject({ blocked: true, reason: 'too-many-links' });
    expect('message' in verdict && verdict.message).toContain('链接太多');
  });

  it('关键词命中被拦，且给人话理由', () => {
    const verdict = checkSpam({ ...base, content: '加微信 领取资料' });
    expect(verdict).toMatchObject({ blocked: true, reason: 'keyword' });
    expect('message' in verdict && verdict.message).toContain('拦截');
  });

  it('机器人型拦截不带 message（接口要假装成功）', () => {
    const honeypot = checkSpam({ ...base, website: 'http://spam.example' });
    expect('message' in honeypot).toBe(false);
    const tooFast = checkSpam({ ...base, renderedAt: Date.now() });
    expect('message' in tooFast).toBe(false);
  });

  it('正常内容放行', () => {
    expect(checkSpam(base)).toEqual({ blocked: false });
  });

  it('两个外链仍在容忍范围内', () => {
    expect(checkSpam({ ...base, content: '看 https://a.com 和 https://b.com' }).blocked).toBe(false);
  });
});

describe('isDuplicate', () => {
  const now = Date.parse('2026-12-25T10:05:00.000Z');

  it('同访客 5 分钟内相同内容算重复', () => {
    const file = { version: 1 as const, items: [item({ createdAt: '2026-12-25T10:03:00.000Z' })] };
    expect(isDuplicate(file, { visitorId: 'v1', content: '写得好' }, now)).toBe(true);
  });

  it('超出时间窗不算', () => {
    const file = { version: 1 as const, items: [item({ createdAt: '2026-12-25T09:50:00.000Z' })] };
    expect(isDuplicate(file, { visitorId: 'v1', content: '写得好' }, now)).toBe(false);
  });

  it('不同访客不算', () => {
    const file = { version: 1 as const, items: [item({ createdAt: '2026-12-25T10:03:00.000Z' })] };
    expect(isDuplicate(file, { visitorId: 'v2', content: '写得好' }, now)).toBe(false);
  });
});

describe('addComment', () => {
  it('新评论是待审状态、绑当前 slug', () => {
    const result = addComment(emptyComments(), {
      slug: 'demo',
      nickname: '小林',
      content: '写得好',
      visitorId: 'v1',
      now: new Date('2026-12-25T10:00:00.000Z'),
    });
    expect(result.item.status).toBe('pending');
    expect(result.item.slug).toBe('demo');
    expect(result.item.parentId).toBeNull();
    expect(result.file.items).toHaveLength(1);
  });

  it('回复已通过的顶层评论会挂上去', () => {
    const parent = item({ id: 'c_root', status: 'approved' });
    const result = addComment({ version: 1, items: [parent] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: '同意',
      parentId: 'c_root',
      visitorId: 'v2',
    });
    expect(result.item.parentId).toBe('c_root');
  });

  it('回复待审的评论 → 仍然挂上去（父通过后层级不丢）', () => {
    const parent = item({ id: 'c_pending', status: 'pending' });
    const result = addComment({ version: 1, items: [parent] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: '同意',
      parentId: 'c_pending',
      visitorId: 'v2',
    });
    expect(result.item.parentId).toBe('c_pending');
  });

  it('回复被拒的评论 → 退化为顶层', () => {
    const parent = item({ id: 'c_rejected', status: 'rejected' });
    const result = addComment({ version: 1, items: [parent] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: '同意',
      parentId: 'c_rejected',
      visitorId: 'v2',
    });
    expect(result.item.parentId).toBeNull();
  });

  it('父与子一起通过后，回复挂在父下面（审核流程主路径）', () => {
    const parent = item({ id: 'c_p', status: 'pending' });
    const added = addComment({ version: 1, items: [parent] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: '同意',
      parentId: 'c_p',
      visitorId: 'v2',
    });
    // 模拟审核台"全选 → 通过"
    const approved = { version: 1 as const, items: added.file.items.map((i) => ({ ...i, status: 'approved' as const })) };
    const tree = buildTree(approved.items);
    expect(tree).toHaveLength(1);
    expect(tree[0].item.id).toBe('c_p');
    expect(tree[0].replies.map((r) => r.id)).toEqual([added.item.id]);
  });

  it('只通过子、父仍待审 → 子降级为顶层（不出现孤儿）', () => {
    const parent = item({ id: 'c_p', status: 'pending' });
    const added = addComment({ version: 1, items: [parent] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: '同意',
      parentId: 'c_p',
      visitorId: 'v2',
    });
    const tree = buildTree([parent, { ...added.item, status: 'approved' }]);
    expect(tree).toHaveLength(1);
    expect(tree[0].item.id).toBe(added.item.id);
    expect(tree[0].replies).toHaveLength(0);
  });

  it('不允许三级嵌套：回复回复 → 退化为顶层', () => {
    const root = item({ id: 'c_root', status: 'approved' });
    const reply = item({ id: 'c_reply', parentId: 'c_root', status: 'approved' });
    const result = addComment({ version: 1, items: [root, reply] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: '再回一层',
      parentId: 'c_reply',
      visitorId: 'v3',
    });
    expect(result.item.parentId).toBeNull();
  });

  it('跨文章的 parentId 不生效', () => {
    const other = item({ id: 'c_other', slug: '另一篇' });
    const result = addComment({ version: 1, items: [other] }, {
      slug: 'demo',
      nickname: '阿黄',
      content: 'x',
      parentId: 'c_other',
      visitorId: 'v2',
    });
    expect(result.item.parentId).toBeNull();
  });

  it('id 不重复', () => {
    const a = addComment(emptyComments(), {
      slug: 'demo',
      nickname: 'a',
      content: 'x',
      visitorId: 'v1',
    });
    const b = addComment(emptyComments(), {
      slug: 'demo',
      nickname: 'a',
      content: 'x',
      visitorId: 'v1',
    });
    expect(a.item.id).not.toBe(b.item.id);
  });
});

describe('buildTree / getCommentTree', () => {
  it('只有已通过的条目进树', () => {
    const file = {
      version: 1 as const,
      items: [
        item({ id: 'a', content: '通过' }),
        item({ id: 'b', status: 'pending' }),
        item({ id: 'c', status: 'rejected' }),
      ],
    };
    const tree = getCommentTree(file, 'demo');
    expect(tree).toHaveLength(1);
    expect(tree[0].item.id).toBe('a');
  });

  it('回复挂在父节点下，且按时间正序', () => {
    const file = {
      version: 1 as const,
      items: [
        item({ id: 'root', createdAt: '2026-12-25T10:00:00.000Z' }),
        item({ id: 'r2', parentId: 'root', createdAt: '2026-12-25T10:02:00.000Z' }),
        item({ id: 'r1', parentId: 'root', createdAt: '2026-12-25T10:01:00.000Z' }),
      ],
    };
    const tree = getCommentTree(file, 'demo');
    expect(tree).toHaveLength(1);
    expect(tree[0].replies.map((reply) => reply.id)).toEqual(['r1', 'r2']);
  });

  it('孤儿回复降级为顶层', () => {
    const file = {
      version: 1 as const,
      items: [item({ id: 'orphan', parentId: 'gone' })],
    };
    const tree = buildTree(file.items);
    expect(tree).toHaveLength(1);
    expect(tree[0].item.id).toBe('orphan');
  });

  it('只统计目标文章的已通过评论', () => {
    const file = {
      version: 1 as const,
      items: [
        item({ id: '1' }),
        item({ id: '2' }),
        item({ id: '3', status: 'pending' }),
        item({ id: '4', slug: '另一篇' }),
      ],
    };
    expect(countComments(file, 'demo')).toBe(2);
    expect(countComments(file)).toBe(3);
    expect(countPending(file)).toBe(1);
  });
});

describe('reviewComments / reviewWithCascade', () => {
  it('通过把状态改成 approved', () => {
    const file = { version: 1 as const, items: [item({ id: 'a', status: 'pending' })] };
    const result = reviewComments(file, ['a'], 'approve');
    expect(result.changed).toBe(1);
    expect(result.file.items[0].status).toBe('approved');
  });

  it('已是目标状态时 changed 为 0（幂等）', () => {
    const file = { version: 1 as const, items: [item({ id: 'a', status: 'approved' })] };
    expect(reviewComments(file, ['a'], 'approve').changed).toBe(0);
  });

  it('不存在的 id 不计入 changed', () => {
    const file = { version: 1 as const, items: [item({ id: 'a' })] };
    expect(reviewComments(file, ['nope'], 'reject').changed).toBe(0);
  });

  it('删除顶层会级联删掉回复', () => {
    const file = {
      version: 1 as const,
      items: [
        item({ id: 'root' }),
        item({ id: 'reply', parentId: 'root' }),
        item({ id: 'keep' }),
      ],
    };
    const result = reviewWithCascade(file, ['root'], 'delete');
    expect(result.changed).toBe(2);
    expect(result.file.items.map((entry) => entry.id)).toEqual(['keep']);
  });

  it('拒绝不级联（父被拒时子评论仍在，只是前台看不见）', () => {
    const file = {
      version: 1 as const,
      items: [item({ id: 'root' }), item({ id: 'reply', parentId: 'root' })],
    };
    const result = reviewWithCascade(file, ['root'], 'reject');
    expect(result.changed).toBe(1);
    expect(result.file.items).toHaveLength(2);
  });

  it('不改动入参', () => {
    const file = { version: 1 as const, items: [item({ id: 'a', status: 'pending' })] };
    reviewComments(file, ['a'], 'approve');
    expect(file.items[0].status).toBe('pending');
  });
});

describe('avatarHue', () => {
  it('同一昵称稳定，不同昵称通常不同', () => {
    expect(avatarHue('小林')).toBe(avatarHue('小林'));
    expect(avatarHue('小林')).toBeGreaterThanOrEqual(0);
    expect(avatarHue('小林')).toBeLessThan(360);
    expect(avatarHue('小林')).not.toBe(avatarHue('阿黄'));
  });
});

describe('留言板保留 slug（FR-405）', () => {
  it('保留名是双下划线开头，不会和真实文章 slug 撞', () => {
    expect(GUESTBOOK_SLUG.startsWith('__')).toBe(true);
    expect(GUESTBOOK_SLUG).toBe('__guestbook__');
  });

  it('isGuestbook 只认这一个值', () => {
    expect(isGuestbook(GUESTBOOK_SLUG)).toBe(true);
    expect(isGuestbook('__guestbook__ ')).toBe(false);
    expect(isGuestbook('guestbook')).toBe(false);
    expect(isGuestbook('why-i-build-my-own-blog')).toBe(false);
  });

  it('留言板的评论走同一张表：按 slug 过滤后互不串味', () => {
    const base = emptyComments();
    const withBoard = addComment(base, { slug: GUESTBOOK_SLUG, nickname: '路人', content: '你好', visitorId: 'v1' }).file;
    const mixed = addComment(withBoard, { slug: 'why-i-build-my-own-blog', nickname: '读者', content: '写得好', visitorId: 'v2' }).file;

    // 落库默认 pending：两边的待审互不影响
    expect(listBySlug(mixed, GUESTBOOK_SLUG)).toHaveLength(1);
    expect(listBySlug(mixed, 'why-i-build-my-own-blog')).toHaveLength(1);
    expect(countPending(mixed)).toBe(2);

    // 审核通过后只出现在自己的页面
    const approved = mixed.items.map((item) => ({ ...item, status: 'approved' as const }));
    const passed = { version: 1 as const, items: approved };
    expect(getCommentTree(passed, GUESTBOOK_SLUG)).toHaveLength(1);
    expect(getCommentTree(passed, 'why-i-build-my-own-blog')).toHaveLength(1);
    expect(getCommentTree(passed, GUESTBOOK_SLUG)[0].item.content).toBe('你好');
    expect(getCommentTree(passed, GUESTBOOK_SLUG)[0].item.slug).toBe(GUESTBOOK_SLUG);
  });
});