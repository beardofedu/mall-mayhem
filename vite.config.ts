import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/mall-mayhem/',
  build: {
    rollupOptions: {
      output: {
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
