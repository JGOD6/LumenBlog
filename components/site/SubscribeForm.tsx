'use client';

import { useState } from 'react';
import styles from './SubscribeForm.module.css';

type State =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'done'; text: string }
  | { kind: 'error'; text: string };

interface Payload {
  ok?: boolean;
  data?: { outcome?: 'created' | 'reactivated' | 'exists' };
  error?: { message?: string; fields?: Record<string, string> };
}

const DONE_TEXT: Record<string, string> = {
  created: '收到。等有下一篇，我会发到你邮箱。',
  reactivated: '欢迎回来，之前的退订我撤掉了。',
  exists: '这个邮箱已经在名单里了，不用重复提交。',
};

/**
 * 邮箱订阅表单（FR-502）。
 *
 * 三个细节：
 * 1. **成功后不禁用输入框**，而是换成一句回执 —— 禁用会让人以为出了错，
 *    而且同一个邮箱再提交一次服务端也会说是 `exists`，不会重复入库。
 * 2. **`source` 由服务端渲染时传进来**（home / footer / post），不靠前端猜 URL：
 *    以后想统计"哪个位置最有效"时，来源字段是可信的。
 * 3. 蜜罐字段 `website` 照评论区的做法：视觉移出、`tabIndex={-1}`、`aria-hidden`。
 */
export function SubscribeForm({ source = 'home' }: { source?: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [fieldError, setFieldError] = useState('');

  const sending = state.kind === 'sending';

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    const form = event.currentTarget;
    const honeypot = (form.elements.namedItem('website') as HTMLInputElement | null)?.value ?? '';

    setState({ kind: 'sending' });
    setFieldError('');

    try {
      const response = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, source, website: honeypot }),
      });
      const payload = (await response.json()) as Payload;

      if (!response.ok || !payload?.ok) {
        const message = payload?.error?.fields?.email ?? payload?.error?.message ?? '订阅失败，请稍后再试';
        setFieldError(message);
        setState({ kind: 'error', text: message });
        return;
      }

      const outcome = payload.data?.outcome ?? 'created';
      setState({ kind: 'done', text: DONE_TEXT[outcome] ?? DONE_TEXT.created });
      setEmail('');
    } catch {
      setState({ kind: 'error', text: '网络出了点问题，请稍后再试' });
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>邮箱</span>
          <input
            type="email"
            name="email"
            value={email}
            required
            maxLength={120}
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(fieldError)}
            aria-describedby="subscribe-hint"
            disabled={sending}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>

        {/* 蜜罐：真人看不见，键盘也够不到 */}
        <div className={styles.honeypot} aria-hidden="true">
          <label>
            网址（请勿填写）
            <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <button type="submit" className="btn btn-primary" disabled={sending || email.trim().length === 0}>
          {sending ? '提交中…' : '订阅'}
        </button>
      </div>

      <p id="subscribe-hint" className={styles.hint} role={state.kind === 'error' ? 'alert' : 'status'}>
        {state.kind === 'done' || state.kind === 'error'
          ? state.text
          : '只在本机记一个邮箱，不发验证信、不追踪打开率，随时可删。'}
      </p>
    </form>
  );
}
