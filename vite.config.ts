import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    // "@/…" → src/…, the shadcn convention the registry components import with.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // Big libraries in their own files: they download in parallel with the
        // app code and stay cached when only the app changes. (Without this the
        // animation library, shared by the login page and the app shell, was
        // hoisted into the entry bundle.)
        codeSplitting: {
          groups: [
            { name: 'motion', test: /node_modules[\\/](motion|motion-dom|motion-utils|framer-motion)[\\/]/ },
            { name: 'd3', test: /node_modules[\\/]d3(-[a-z]+)?[\\/]/ },
            { name: 'socket', test: /node_modules[\\/](socket\.io-client|engine\.io-client|socket\.io-parser|engine\.io-parser|@socket\.io)[\\/]/ },
          ],
        },
      },
    },
  },
})
