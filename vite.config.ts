import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  // Relative base (`./`) ensures the built `dist/` bundle works cleanly on
  // itch.io HTML5 ZIP, GitHub Pages, Vercel, Netlify, and desktop wrappers (Tauri/Electron).
  base: process.env.VITE_BASE_PATH || './',
  resolve: {
    alias: {
      '@domain': path.resolve(__dirname, './src/domain'),
      '@application': path.resolve(__dirname, './src/application'),
      '@infrastructure': path.resolve(__dirname, './src/infrastructure'),
      '@presentation': path.resolve(__dirname, './src/presentation')
    }
  },
  server: {
    port: 3000,
    open: false,
    watch: {
      ignored: ['**/art/**', '**/Mejoras a futuro/**', '**/release/**']
    }
  },
  build: {
    assetsInlineLimit: 0,
    target: 'es2022',
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
          three: ['three']
        }
      }
    }
  }
});
