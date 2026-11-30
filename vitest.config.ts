import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    // The seeded random-edit suites re-parse whole documents per case and take
    // several seconds each; the default 5 s limit trips when the machine is busy.
    testTimeout: 120_000,
  },
})
