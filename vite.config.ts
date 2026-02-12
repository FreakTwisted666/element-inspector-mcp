import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: 'src/mcp-app.ts',
      output: {
        entryFileNames: 'mcp-app.html',
        format: 'es',
      },
    },
    target: 'es2022',
  },
  publicDir: false,
});
