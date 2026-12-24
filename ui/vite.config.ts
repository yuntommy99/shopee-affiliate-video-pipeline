import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4321',
      '/output': 'http://localhost:4321',
      '/inputs': 'http://localhost:4321',
      '/3d-stage': 'http://localhost:4321',
      '/vendor': 'http://localhost:4321',
    },
  },
});
