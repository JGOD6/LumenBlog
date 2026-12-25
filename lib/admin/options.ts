/**
 * 编辑器侧栏用的候选值（分类 / 标签 / 专栏）。
 * 从现有文章聚合而不是读某个"分类表"，因为这个项目里分类是自由文本 ——
 * 写的人越多越容易长出新分类，与其维护一份清单，不如让写过的自然成为选项。
 */
import { listAllPosts } from './content';

export interface EditorOptions {
  categories: string[];
  tags: string[];
  seriesList: string[];
}

export function editorOptions(): EditorOptions {
  const posts = listAllPosts();
  const categories = new Set<string>();
  const tags = new Set<string>();
  const series = new Set<string>();

  for (const post of posts) {
    for (const item of post.categories) categories.add(item);
    for (const item of post.tags) tags.add(item);
    if (post.series) series.add(post.series);
  }

  return {
    categories: [...categories].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    tags: [...tags].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    seriesList: [...series].sort((a, b) => a.localeCompare(b, 'zh-CN')),
  };
}
