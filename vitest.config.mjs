import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Hook tests run real git pushes through the hooks (4.6-6.1 s each on Windows), above the 5000 ms default.
  test: { testTimeout: 30000, hookTimeout: 30000 },
});
