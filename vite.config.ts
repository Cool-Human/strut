import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the built app runs from any folder and inside Tauri.
  base: './',
  plugins: [svelte()],
  server: { port: 5173, strictPort: true },
  test: { include: ['tests/**/*.test.ts'] },
})
