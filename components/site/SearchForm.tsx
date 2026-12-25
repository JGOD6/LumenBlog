'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import styles from './SearchForm.module.css';

interface SearchFormProps {
  initialQuery?: string;
  /** 已索引篇数，用于占位提示 */
  total?: number;
}

/** 独立搜索页的大输入框：提交后把 q 写进 URL，结果由服务端渲染 */
export function SearchForm({ initialQuery = '', total }: SearchFormProps) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);

  useEffect(() => {
    setValue(initialQuery);
  }, [initialQuery]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = value.trim();
    router.push(query ? `/search?q=${encodeURIComponent(query)}` : '/search');
  };

  return (
    <form className={styles.form} role="search" onSubmit={onSubmit}>
      <span className={styles.icon} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" strokeLinecap="round" />
        </svg>
      </span>

      <input
        className={styles.input}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={total ? `在 ${total} 篇里搜标题、标签或正文…` : '搜标题、标签或正文…'}
        aria-label="搜索关键词"
        autoComplete="off"
        spellCheck={false}
      />

      {value ? (
        <button
          type="button"
          className={styles.clear}
          onClick={() => setValue('')}
          aria-label="清空关键词"
          title="清空"
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      ) : null}

      <button type="submit" className={styles.submit}>
        搜索
      </button>
    </form>
  );
}
