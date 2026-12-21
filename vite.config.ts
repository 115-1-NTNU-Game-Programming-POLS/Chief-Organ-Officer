import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  resolve: { dedupe: ['three'] },
  optimizeDeps: { include: ['three', 'three/addons/postprocessing/EffectComposer.js', 'three/addons/postprocessing/RenderPass.js', 'three/addons/postprocessing/OutputPass.js', 'three/addons/postprocessing/Pass.js'] },
  // The bundle ships Three.js, whose MIT license requires its notice to travel with every copy.
  build: { target: 'es2022', chunkSizeWarningLimit: 900, license: { fileName: 'third-party-licenses.md' } },
  test: { include: ['test/**/*.test.ts'] },
});
