import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The app is published at https://urbiverso.github.io/apps.jogo-de-xadrez/ (GitHub Pages),
// so every asset URL must be relative to this base (see import.meta.env.BASE_URL).
export default defineConfig({
  base: '/apps.jogo-de-xadrez/',
  plugins: [react()],
  build: {
    // The copyright and license texts of every bundled dependency (chess.js, React, the fonts),
    // which their licenses ask to ship with the app; the minifier drops them from the code. Only
    // third-party notices: it says nothing about the license of Xadrezverso's own code. Linked
    // from "Sobre" (src/ui/screens/AboutScreen.tsx). Plain text, so browsers show it.
    license: { fileName: 'licencas-de-terceiros.txt' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
