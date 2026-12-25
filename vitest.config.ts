import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: { '@': root.replace(/[\\/]$/, '') },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // Shiki 首次加载 20 种语言要一两秒，别用默认的 5 秒卡线
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: ['default'],
  },
});
