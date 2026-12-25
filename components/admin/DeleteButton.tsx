'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiFetch, errorText } from './client';
import styles from './DeleteButton.module.css';

interface DeleteButtonProps {
  endpoint: string;
  confirmText: string;
  successText?: string;
  /** 删除成功后是否跳走（编辑页删完就不该留在原页） */
  redirectTo?: string;
  label?: string;
}

/**
 * 通用删除按钮。
 * 用 `window.confirm` 而不是自绘弹窗：原生确认框在键盘、屏幕阅读器和移动端上
 * 的行为都是正确的，自绘要重新实现一遍焦点陷阱才能达到同等水平，对一个本地后台不值得。
 */
export function DeleteButton({
  endpoint,
  confirmText,
  successText = '已删除',
  redirectTo,
  label = '删除',
}: DeleteButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 3000);
    return () => clearTimeout(timer);
  }, [done]);

  async function run() {
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    const result = await apiFetch(endpoint, { method: 'DELETE' });
    setBusy(false);

    if (!result.ok) {
      setError(errorText(result.error));
      return;
    }

    setDone(true);
    if (redirectTo) {
      router.push(redirectTo);
    }
    router.refresh();
  }

  return (
    <span className={styles.wrap}>
      <button type="button" className={styles.button} onClick={run} disabled={busy}>
        {busy ? '删除中…' : label}
      </button>
      {error ? (
        <span className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
      {done ? <span className={styles.done}>{successText}</span> : null}
    </span>
  );
}
