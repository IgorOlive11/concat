import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
export default defineConfig({ plugins: [solid()], clearScreen: false, server: { port: 1420, strictPort: true, fs: { allow: ['..'] } }, worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 6000 } });
