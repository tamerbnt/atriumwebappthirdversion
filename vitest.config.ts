import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    globals: true,
    include: [
      'src/atrium/**/*.test.{ts,tsx}',
      'src/website/__tests__/*.test.{ts,tsx}',
      'src/lib/supabase/__tests__/*.test.ts',
      'src/lib/cards/__tests__/*.test.{ts,tsx}',
      'src/utils/__tests__/*.test.{ts,tsx}',
      'src/services/**/*.test.{ts,tsx}',
    ],
  },
});
