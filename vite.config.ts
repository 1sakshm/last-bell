import { defineConfig } from 'vite';

export default defineConfig({
  base: '/last-bell/',
  server: { host: '0.0.0.0' },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/three.core.js')) return 'three-core';
          if (id.includes('/three/build/three.module.js')) return 'three-renderer';
          if (id.includes('/three/examples/')) return 'three-extras';
          return undefined;
        },
      },
    },
  },
});
