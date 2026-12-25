// ESLint 9 扁平配置。规则来自 eslint-config-next（通过 FlatCompat 桥接它的 eslintrc 格式）。
// 运行：npm run lint
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const config = [
  {
    // 只 lint 源码；产物、依赖、数据与备份不是代码
    ignores: [
      '.next/**',
      'node_modules/**',
      'backups/**',
      'data/**',
      'public/**',
      'next-env.d.ts',
      '**/*.min.js',
    ],
  },
  // 让 `eslint .` 把 ts/tsx 也纳入检查范围（ESLint 9 没有 --ext）
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // Markdown 管线里处理的是 unist/hast 的松散节点，类型能说的是 any
      '@typescript-eslint/no-explicit-any': 'off',
      // 正文图片由 /uploads 路由直出（不走 next/image 的优化服务），本地文件不参与构建
      '@next/next/no-img-element': 'off',
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    rules: {
      // Node 脚本里 console 是输出手段
      'no-console': 'off',
    },
  },
];

export default config;
