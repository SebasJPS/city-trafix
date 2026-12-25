import { defineConfig } from 'vitest/config';
import { boardAddress } from './scripts/publish.ts';

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  // Auf dem eigenen Webspace liegt die Liste neben dem Spiel, siehe public/api. GitHub Pages führt kein PHP aus.
  const board = pages ? (boardAddress(process.env.LEADERBOARD_URL) ?? '') : 'api/leaderboard.php';
  return {
    base: './',
    define: { 'import.meta.env.VITE_LEADERBOARD_URL': JSON.stringify(board) },
    // Auf GitHub Pages liegt das Spiel hinter der Startseite aus site/, ohne den PHP-Teil aus public/.
    ...(pages && { publicDir: false, build: { outDir: 'dist-pages/spielen' } }),
    test: { include: ['tests/**/*.test.ts'], testTimeout: 400_000, hookTimeout: 400_000 },
  };
});
