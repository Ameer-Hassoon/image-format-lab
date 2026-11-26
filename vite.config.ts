/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The jSquash codecs ship their own .wasm files and must not be pre-bundled,
// otherwise Vite rewrites the paths and the WebAssembly fails to load.
const wasmCodecs = ['@jsquash/avif', '@jsquash/jpeg', '@jsquash/png', '@jsquash/webp', '@jsquash/oxipng']

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    exclude: wasmCodecs,
    include: ['imagetracerjs'],
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'node',
  },
})
