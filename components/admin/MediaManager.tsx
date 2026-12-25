'use client';

import { useCallback, useRef, useState } from 'react';
import { apiFetch, errorText } from './client';
import styles from './MediaManager.module.css';

export interface MediaItem {
  name: string;
  url: string;
  size: number;
  uploadedAt: string;
}

interface MediaManagerProps {
  initialItems: MediaItem[];
  maxBytes: number;
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function MediaManager({ initialItems, maxBytes }: MediaManagerProps) {
  const [items, setItems] = useState<MediaItem[]>(initialItems);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const copy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? null : current)), 1600);
    } catch {
      // 非安全上下文（http + 非 localhost）下 clipboard 不可用，退回选区复制
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? null : current)), 1600);
    }
  }, []);

  const upload = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setError(null);
      setNote(null);
      setUploading(list.length);

      const fresh: MediaItem[] = [];
      for (const file of list) {
        if (file.size > maxBytes) {
          setError(`「${file.name}」超过 ${humanSize(maxBytes)} 上限`);
          continue;
        }
        const body = new FormData();
        body.append('file', file);
        const result = await apiFetch<{ item: MediaItem; note: string | null }>('/api/upload', {
          method: 'POST',
          body,
        });
        if (result.ok) {
          fresh.push(result.data.item);
          if (result.data.note) setNote(result.data.note);
        } else {
          setError(`${file.name}：${errorText(result.error)}`);
        }
      }

      setItems((prev) => [...fresh, ...prev]);
      setUploading(0);
      if (fresh.length > 0) setNote((prev) => prev ?? `已上传 ${fresh.length} 个文件`);
    },
    [maxBytes],
  );

  async function remove(item: MediaItem) {
    if (!window.confirm(`删除 ${item.name}？如果文章里正在用它，图片会变成裂图。`)) return;
    const result = await apiFetch(`/api/media?path=${encodeURIComponent(item.url)}`, { method: 'DELETE' });
    if (!result.ok) {
      setError(errorText(result.error));
      return;
    }
    setItems((prev) => prev.filter((entry) => entry.url !== item.url));
  }

  return (
    <div className={styles.wrap}>
      <div
        className={`${styles.drop} ${dragging ? styles.dropping : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void upload(event.dataTransfer.files);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) void upload(event.target.files);
            event.target.value = '';
          }}
        />
        <p className={styles.dropTitle}>把图片拖进来，或者</p>
        <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()}>
          选择文件
        </button>
        <p className={styles.dropHint}>
          支持 JPG / PNG / GIF / WebP / AVIF，单个不超过 {humanSize(maxBytes)}。
          文件名会被重写（带时间戳与随机串），所以同名文件不会互相覆盖。
          SVG 不支持 —— 它能携带脚本。
        </p>
        {uploading > 0 ? <p className={styles.uploading}>正在上传 {uploading} 个文件…</p> : null}
      </div>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {note ? <p className={styles.note}>{note}</p> : null}

      {items.length === 0 ? (
        <p className="empty-state">媒体库还是空的。上传第一张图，编辑器里就能直接引用。</p>
      ) : (
        <ul className={styles.grid} role="list">
          {items.map((item) => (
            <li key={item.url} className={styles.card}>
              <div className={styles.thumb}>
                {/* 上传件的原始尺寸不可控，用 object-fit 固定容器，避免网格被撑变形 */}
                <img src={item.url} alt={item.name} loading="lazy" />
              </div>
              <div className={styles.meta}>
                <span className={styles.name} title={item.name}>
                  {item.name}
                </span>
                <span className={styles.size}>{humanSize(item.size)}</span>
              </div>
              <div className={styles.actions}>
                <button type="button" onClick={() => void copy(item.url, `${item.url}:url`)}>
                  {copied === `${item.url}:url` ? '已复制' : '复制地址'}
                </button>
                <button type="button" onClick={() => void copy(`![](${item.url})`, `${item.url}:md`)}>
                  {copied === `${item.url}:md` ? '已复制' : 'Markdown'}
                </button>
                <button type="button" className={styles.remove} onClick={() => void remove(item)}>
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
