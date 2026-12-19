import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5260, strictPort: true },
  test: { include: ['src/**/*.test.ts'] },
} as never);
