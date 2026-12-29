import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  root: 'src',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    target: 'es2022',
  },
  plugins: [viteSingleFile()],
  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
  },
})
