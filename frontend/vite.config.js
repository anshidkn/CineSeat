import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const django = { target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8000', changeOrigin: true }
const proxy = { '/api/': django, '/media/': django }

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy },
  preview: { proxy },
  test: {
    environment: 'jsdom',
    globals: true,
    css: true,
    setupFiles: ['./src/test/setup.js'],
    restoreMocks: true,
    clearMocks: true,
  },
})
