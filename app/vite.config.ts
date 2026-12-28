import { defineConfig } from 'vite';
import { ptBr } from './monaco-ptbr';
import solid from 'vite-plugin-solid';
export default defineConfig({
  plugins: [ptBr(), solid()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, fs: { allow: ['..'] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
});
