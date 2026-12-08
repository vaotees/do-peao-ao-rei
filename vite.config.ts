import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The app is published at https://urbiverso.github.io/apps.jogo-de-xadrez/ (GitHub Pages),
// so every asset URL must be relative to this base (see import.meta.env.BASE_URL).
export default defineConfig({
  base: '/apps.jogo-de-xadrez/',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
