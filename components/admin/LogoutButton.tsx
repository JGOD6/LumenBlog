'use client';

import { useState } from 'react';
import { apiFetch } from './client';
import styles from './LogoutButton.module.css';

export function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    await apiFetch('/api/auth/logout', { method: 'POST' });
    // 整页跳转：清掉所有已缓存的 RSC 结果，避免回退键看到后台内容
    window.location.href = '/admin/login';
  }

  return (
    <button type="button" className={styles.button} onClick={logout} disabled={busy}>
      {busy ? '退出中…' : '退出登录'}
    </button>
  );
}
