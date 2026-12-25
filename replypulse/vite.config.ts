import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build inlines everything into one dist/index.html, so the demo opens by
// double-click and works with no internet at a customer's shop.
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
});
