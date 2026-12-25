'use client';

import { useState } from 'react';
import { apiFetch, errorText } from './client';
import styles from './AuthForm.module.css';

interface AuthFormProps {
  /** 服务端注入：本机是否已经有 data/admin.json */
  initialized: boolean;
  nextPath: string;
  /**
   * 模板默认口令。只有"全新实例 + 没设 LUMEN_ADMIN_PASSWORD"时才有值，
   * 用来在登录框上方提示读者第一次该输什么。改过密码后服务端就不再传了。
   */
  defaultPasswordHint?: string | null;
}

/**
 * 后台登录。
 *
 * 模板化之后只有一种形态：**输入密码**。
 * 首次运行不再是"设置密码"表单，而是由服务端在第一次登录时用默认口令播种
 * 管理员（见 lib/auth.ts `ensureAdminSeeded`），所以这里只需要把默认口令提示出来，
 * 读者登录后到「站点设置 → 账号安全」改掉即可。
 */
export function AuthForm({ initialized, nextPath, defaultPasswordHint }: AuthFormProps) {
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const firstRun = !initialized;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const result = await apiFetch<{ authenticated: boolean }>('/api/auth/login', {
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
      <p className={styles.kicker}>{firstRun ? '首次使用' : '欢迎回来'}</p>
      <h1 className={styles.title}>
        {firstRun ? (defaultPasswordHint ? '登录后台（默认密码）' : '登录后台') : '登录后台'}
      </h1>
      <p className={styles.lead}>
        {firstRun
          ? defaultPasswordHint
            ? '这是一个博客模板，第一次登录用默认口令即可，进后台后请立刻改成自己的密码。'
            : '这个实例还没有管理员，而且默认口令被关掉了：先设环境变量 LUMEN_ADMIN_PASSWORD，或用 POST /api/auth/setup 建一个，再回来登录。'
          : '输入你在「站点设置 → 账号安全」里设置的管理密码。'}
      </p>

      {firstRun && defaultPasswordHint ? (
        <p className={styles.firstRun}>
          默认密码：<code>{defaultPasswordHint}</code>
          <br />
          登录后到「站点设置 → 账号安全」修改；也可以用环境变量
          <code>LUMEN_ADMIN_PASSWORD</code> 指定自己的初始密码。
        </p>
      ) : null}

      <label className={styles.field}>
        <span className={styles.label}>密码</span>
        <input
          className={styles.input}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          autoFocus
          required
        />
      </label>

      <label className={styles.checkbox}>
        <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
        <span>在这台设备上保持登录 30 天</span>
      </label>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <button className={`btn btn-primary ${styles.submit}`} type="submit" disabled={busy || !password}>
        {busy ? '处理中…' : '登录'}
      </button>

      <p className={styles.hint}>
        忘记密码？删掉 <code>data/admin.json</code> 并重启服务，会重新用默认口令初始化；
        想在部署前就定好口令，用环境变量 <code>LUMEN_ADMIN_PASSWORD</code>。
      </p>
    </form>
  );
}
