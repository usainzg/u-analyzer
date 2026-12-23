import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative addresses, so the built app works in any folder of a site.
  base: './',
  // The libraries' licences ask for their notices to travel with the app.
  build: { license: { fileName: 'licenses.md' } },
  plugins: [react()],
  server: { port: 5173 },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
