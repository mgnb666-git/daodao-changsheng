import { defineConfig } from 'vitest/config';

// Experiment-only test configuration for P2A S2+ integration tests.
// The P1 vitest.config.ts is intentionally left untouched.
export default defineConfig({
  test: {
    include: [
      'tests/unit/p2a-save/**/*.test.ts',
      'tests/integration/p2a-save/**/*.test.ts',
    ],
    environment: 'node',
    pool: 'threads',
    restoreMocks: true,
    reporters: ['default'],
    testTimeout: 30_000,
  },
});
