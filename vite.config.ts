/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The jSquash codecs ship their own .wasm files and must not be pre-bundled,
// otherwise Vite rewrites the paths and the WebAssembly fails to load.
const wasmCodecs = ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/png', '@jsquash/webp', '@jsquash/oxipng']

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/, set through BASE_PATH in the deploy workflow.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    exclude: wasmCodecs,
    include: ['imagetracerjs'],
  },
  worker: {
    format: 'es',
  },
  // On this machine "localhost" resolves to IPv6 only, while some browsers
  // connect over IPv4. Binding to 127.0.0.1 works for both.
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
