import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The app is published at https://vaotees.github.io/do-peao-ao-rei/ (GitHub Pages),
// so every asset URL must be relative to this base (see import.meta.env.BASE_URL).
export default defineConfig({
  base: '/do-peao-ao-rei/',
  plugins: [react()],
  build: {
    // The copyright and license texts of every bundled dependency (chess.js, React, the fonts),
    // which their licenses ask to ship with the app; the minifier drops them from the code. Only
    // third-party notices: it says nothing about the license of the app's own code. Linked
    // from "Sobre" (src/ui/screens/AboutScreen.tsx). Plain text, so browsers show it.
    license: { fileName: 'licencas-de-terceiros.txt' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
