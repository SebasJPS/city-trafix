import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  base: './',
  // Auf GitHub Pages liegt das Spiel hinter der Startseite aus site/, ohne den PHP-Teil aus public/.
  ...(mode === 'pages' && { publicDir: false, build: { outDir: 'dist-pages/spielen' } }),
  test: { include: ['tests/**/*.test.ts'], testTimeout: 400_000, hookTimeout: 400_000 },
}));
