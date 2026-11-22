import { defineConfig } from 'vitest/config';

/** Phase 9B: benchmarks, run on demand (`npm run bench:insights`); never part of `npm test`, never pass/fail on timing. */
export default defineConfig({
  test: { include: ['packages/*/bench/**/*.bench.ts'], environment: 'node', testTimeout: 600_000 },
});
