import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// Static build: relative base so dist/ opens from a laptop (file://) or any static host.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src'), '@mock': path.resolve(__dirname, 'mock') } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 4000, sourcemap: false },
  server: { port: 5199, host: true },
  preview: { port: 5199 },
})
