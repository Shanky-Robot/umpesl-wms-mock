import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import path from 'node:path'

// `vite build`             → dist/       (static host; service worker mock)
// `vite build --mode file` → dist-file/index.html (one self-contained file; opens from file:// with no server)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'file' ? [viteSingleFile()] : [])],
  resolve: { alias: { '@': path.resolve(__dirname, 'src'), '@mock': path.resolve(__dirname, 'mock') } },
  worker: { format: 'es' },
  build: { outDir: mode === 'file' ? 'dist-file' : 'dist', chunkSizeWarningLimit: 6000, sourcemap: false },
  server: { port: 5199, host: true },
  preview: { port: 5199 },
}))
