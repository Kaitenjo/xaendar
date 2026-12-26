import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  // Replaced with the nonce of each page by the proxy of the suite
  html: { cspNonce: '__NONCE__' },
  build: {
    emptyOutDir: true,
    outDir: '../dist/client'
  },
  server: {
    port: Number(process.env['PORT'] ?? 4200),
    strictPort: true
  }
});
