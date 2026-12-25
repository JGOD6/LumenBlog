'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, errorText } from './client';
import styles from './SettingsForm.module.css';

interface SettingsFormProps {
  initial: {
    name: string;
    cnName: string;
    title: string;
    tagline: string;
    description: string;
    url: string;
    authorName: string;
    authorRole: string;
    authorBio: string;
    github: string;
    email: string;
    copyright: string;
    icp: string;
    builtWith: string;
  };
  customized: boolean;
}

const FIELDS = [
  { key: 'name', label: '站点名', hint: '显示在页头、页脚与标题后缀' },
  { key: 'cnName', label: '中文名', hint: '页头 logo 右侧的小字' },
  { key: 'title', label: '完整标题', hint: '浏览器标签与社交卡片' },
  { key: 'tagline', label: '副标题', hint: '页脚与首页 hero 下方' },
  { key: 'authorName', label: '作者名', hint: '文章页与作者卡' },
  { key: 'authorRole', label: '作者身份', hint: '一句话说明你在做什么' },
  { key: 'url', label: '站点地址', hint: '用于 RSS 与 canonical，例如 https://blog.example.com' },
  { key: 'github', label: 'GitHub', hint: '' },
  { key: 'email', label: '邮箱', hint: '页脚"写邮件"的目标地址' },
  { key: 'copyright', label: '版权说明', hint: '页脚 © 后面那段' },
  { key: 'icp', label: '备案号', hint: '留空则不显示' },
  { key: 'builtWith', label: '技术签名', hint: '页脚右下角' },
] as const;

export function SettingsForm({ initial, customized }: SettingsFormProps) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' });
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMessage, setPwdMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submitSite(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setFields({});

    const result = await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify(form) });
    setBusy(false);

    if (!result.ok) {
      setFields(result.error.fields ?? {});
      setMessage({ tone: 'error', text: errorText(result.error) });
      return;
    }
    setMessage({ tone: 'ok', text: '已保存，前台已刷新（标题、页头、页脚立即生效）' });
    router.refresh();
  }

  async function resetSite() {
    if (!window.confirm('恢复成代码里的默认文案？data/settings.json 会被删除。')) return;
    setBusy(true);
    const result = await apiFetch('/api/settings', { method: 'DELETE' });
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: 'error', text: errorText(result.error) });
      return;
    }
    window.location.reload();
  }

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    setPwdMessage(null);
    if (pwd.next !== pwd.confirm) {
      setPwdMessage({ tone: 'error', text: '两次输入的新密码不一致' });
      return;
    }
    setPwdBusy(true);
    const result = await apiFetch('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword: pwd.current, newPassword: pwd.next }),
    });
    setPwdBusy(false);

    if (!result.ok) {
      setPwdMessage({ tone: 'error', text: errorText(result.error) });
      return;
    }
    setPwd({ current: '', next: '', confirm: '' });
    setPwdMessage({ tone: 'ok', text: '密码已更新。当前会话仍然有效，下次登录用新密码。' });
  }

  return (
    <div className={styles.wrap}>
      <form className={`card ${styles.panel}`} onSubmit={submitSite}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>站点文案</h2>
          <span className={`${styles.tag} ${customized ? styles.tagOn : ''}`}>
            {customized ? '已自定义' : '使用默认值'}
          </span>
        </div>
        <p className={styles.panelLead}>
          保存后写入 <code>data/settings.json</code> 并让全站页面失效重建。清空某个输入框 = 该字段回到默认值。
        </p>

        <div className={styles.grid}>
          {FIELDS.map((field) => (
            <label key={field.key} className={styles.field}>
              <span className={styles.label}>{field.label}</span>
              <input
                className={styles.input}
                value={form[field.key]}
                onChange={(event) => set(field.key, event.target.value)}
                aria-invalid={Boolean(fields[field.key])}
              />
              {fields[field.key] ? (
                <span className={styles.fieldError}>{fields[field.key]}</span>
              ) : field.hint ? (
                <span className={styles.hint}>{field.hint}</span>
              ) : null}
            </label>
          ))}
        </div>

        <label className={`${styles.field} ${styles.wide}`}>
          <span className={styles.label}>站点描述</span>
          <textarea
            className={styles.textarea}
            rows={3}
            value={form.description}
            onChange={(event) => set('description', event.target.value)}
          />
          <span className={styles.hint}>用于 SEO 描述与社交分享摘要，200 字以内</span>
        </label>

        <label className={`${styles.field} ${styles.wide}`}>
          <span className={styles.label}>作者简介</span>
          <textarea
            className={styles.textarea}
            rows={3}
            value={form.authorBio}
            onChange={(event) => set('authorBio', event.target.value)}
          />
          <span className={styles.hint}>显示在文章页底部的作者卡</span>
        </label>

        {message ? (
          <p className={`${styles.message} ${message.tone === 'ok' ? styles.ok : styles.bad}`} role="status">
            {message.text}
          </p>
        ) : null}

        <div className={styles.panelFoot}>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? '保存中…' : '保存并刷新站点'}
          </button>
          <button className={styles.ghost} type="button" onClick={resetSite} disabled={busy}>
            恢复默认
          </button>
        </div>
      </form>

      <form className={`card ${styles.panel}`} onSubmit={submitPassword}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>账号安全</h2>
        </div>
        <p className={styles.panelLead}>
          口令用 scrypt 加盐哈希存在 <code>data/admin.json</code>，会话是签名 Cookie，服务端不存 session。
          改密码需要验证当前密码。
        </p>

        <div className={styles.grid}>
          <label className={styles.field}>
            <span className={styles.label}>当前密码</span>
            <input
              className={styles.input}
              type="password"
              autoComplete="current-password"
              value={pwd.current}
              onChange={(event) => setPwd((prev) => ({ ...prev, current: event.target.value }))}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>新密码</span>
            <input
              className={styles.input}
              type="password"
              autoComplete="new-password"
              value={pwd.next}
              onChange={(event) => setPwd((prev) => ({ ...prev, next: event.target.value }))}
            />
            <span className={styles.hint}>至少 10 位，含字母与数字</span>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>确认新密码</span>
            <input
              className={styles.input}
              type="password"
              autoComplete="new-password"
              value={pwd.confirm}
              onChange={(event) => setPwd((prev) => ({ ...prev, confirm: event.target.value }))}
            />
          </label>
        </div>

        {pwdMessage ? (
          <p className={`${styles.message} ${pwdMessage.tone === 'ok' ? styles.ok : styles.bad}`} role="status">
            {pwdMessage.text}
          </p>
        ) : null}

        <div className={styles.panelFoot}>
          <button className="btn" type="submit" disabled={pwdBusy || !pwd.current || !pwd.next}>
            {pwdBusy ? '更新中…' : '更新密码'}
          </button>
        </div>
      </form>
    </div>
  );
}
