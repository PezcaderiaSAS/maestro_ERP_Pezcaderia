import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\')) {
            return 'vendor-react';
          }
          if (id.includes('zustand')) {
            return 'vendor-state';
          }
          if (id.includes('@supabase')) {
            return 'vendor-supabase';
          }
          if (id.includes('lucide-react')) {
            return 'vendor-ui-icons';
          }
          if (id.includes('sweetalert2')) {
            return 'vendor-swal';
          }
          if (id.includes('zod') || id.includes('date-fns') || id.includes('clsx') || id.includes('tailwind-merge')) {
            return 'vendor-utils';
          }
        },
      },
    },
  },
  server: {
    port: 3000,
    open: true,
    watch: {
      ignored: ['**/playwright-report/**', '**/test-results/**', '**/.git/**']
    },
    proxy: {
      '/api/pollinations': {
        target: 'https://image.pollinations.ai',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/pollinations/, ''),
        timeout: 120000,
        secure: true
      }
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    testTimeout: 20000,
    hookTimeout: 30000,
    teardownTimeout: 30000,
    setupFiles: './src/tests/setup.ts',
    include: ['src/tests/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['**/node_modules/**', 'dist', '.idea', '.git', '.cache', 'tests/e2e/**', 'agent-skills/**'],
  },
});
