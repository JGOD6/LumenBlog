/**
 * Frontmatter schema。
 * 设计取向：**宽进严出** —— 读者的列表页绝不能因为作者漏写一个字段就崩掉，
 * 所以除 title 外全部可选并带默认值，title 缺失时用文件名兜底。
 */
import { z } from 'zod';

const dateLike = z.union([z.string(), z.date()]);

const stringList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((value) => {
    if (!value) return [];
    const list = Array.isArray(value) ? value : value.split(/[,，]/);
    return list.map((item) => item.trim()).filter(Boolean);
  });

export const frontmatterSchema = z
  .object({
    title: z.string().optional(),
    slug: z.string().optional(),
    summary: z.string().optional(),
    description: z.string().optional(),
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    categories: stringList,
    tags: stringList,
    series: z.string().optional().nullable(),
    seriesOrder: z.number().optional().nullable(),
    status: z.enum(['draft', 'scheduled', 'published', 'archived']).optional(),
    publishedAt: dateLike.optional(),
    updatedAt: dateLike.optional(),
    date: dateLike.optional(),
    featured: z.boolean().optional(),
    pinned: z.boolean().optional(),
    draft: z.boolean().optional(),
    lang: z.enum(['zh', 'en']).optional(),
    seo: z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
        ogImage: z.string().optional(),
        canonical: z.string().optional(),
        noindex: z.boolean().optional(),
      })
      .partial()
      .optional(),
  })
  .passthrough();

export type RawFrontmatter = z.infer<typeof frontmatterSchema>;
