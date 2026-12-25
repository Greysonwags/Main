import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build inlines everything into one dist/index.html, so the demo opens by
// double-click and works with no internet at a customer's shop.
export default defineConfig({
  // In development, `npm run server` runs beside Vite and answers /api.
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  plugins: [react(), tailwindcss(), viteSingleFile()],
});
