'use client';

import { useState } from 'react';
import { apiFetch, errorText } from './client';
import styles from './AuthForm.module.css';

type Mode = 'login' | 'setup';

interface AuthFormProps {
  initialized: boolean;
  nextPath: string;
}

/**
 * 登录 / 首启设置密码。
 *
 * 一个表单两种形态，而不是两个页面：因为"有没有管理员"这个状态由服务端渲染时注入，
 * 客户端不需要再判断一次，也就不存在"打开页面先闪一下登录框再变设置框"的问题。
 */
export function AuthForm({ initialized, nextPath }: AuthFormProps) {
  const [mode] = useState<Mode>(initialized ? 'login' : 'setup');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSetup = mode === 'setup';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (isSetup && password !== confirm) {
      setError('两次输入的密码不一致');
      return;
    }

    setBusy(true);
    const result = isSetup
      ? await apiFetch<{ authenticated: boolean }>('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({ password }),
        })
      : await apiFetch<{ authenticated: boolean }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ password, remember }),
        });
    setBusy(false);

    if (!result.ok) {
      setError(errorText(result.error));
      return;
    }
    // 硬跳转：让服务端重新渲染带会话的页面，避免客户端路由缓存住未登录的 RSC 结果
    window.location.href = nextPath || '/admin';
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <p className={styles.kicker}>{isSetup ? '首次使用' : '欢迎回来'}</p>
      <h1 className={styles.title}>{isSetup ? '设置管理密码' : '登录后台'}</h1>
      <p className={styles.lead}>
        {isSetup
          ? '这个密码只存在本机的 data/admin.json 里（scrypt 加盐哈希），不上传任何地方。'
          : '输入你在首次使用时设置的管理密码。'}
      </p>

      <label className={styles.field}>
        <span className={styles.label}>密码</span>
        <input
          className={styles.input}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={isSetup ? '至少 10 位，含字母与数字' : '••••••••'}
          autoComplete={isSetup ? 'new-password' : 'current-password'}
          autoFocus
          required
        />
      </label>

      {isSetup ? (
        <>
          <label className={styles.field}>
            <span className={styles.label}>再输一次</span>
            <input
              className={styles.input}
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <ul className={styles.rules}>
            <li>至少 10 位</li>
            <li>包含字母</li>
            <li>包含数字</li>
          </ul>
        </>
      ) : (
        <label className={styles.checkbox}>
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          <span>在这台设备上保持登录 30 天</span>
        </label>
      )}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <button className={`btn btn-primary ${styles.submit}`} type="submit" disabled={busy || !password}>
        {busy ? '处理中…' : isSetup ? '设置并进入后台' : '登录'}
      </button>

      <p className={styles.hint}>
        忘记密码？删掉 <code>data/admin.json</code> 后刷新本页，会重新进入初始化流程。
      </p>
    </form>
  );
}
