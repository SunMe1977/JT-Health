import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // Component-Tests (*.component.test.tsx) laufen mit DOM.
    environmentMatchGlobs: [['**/*.component.test.tsx', 'jsdom']],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/vite-env.d.ts',
        'src/DemoPlayer.tsx',
        'src/pages/**',
        'src/ui.tsx',
      ],
      thresholds: {
        // Ratchet: knapp unter Ist-Stand (25/15/24/23) — jeder Abfall
        // bricht CI. Bei neuen Tests Thresholds schrittweise anheben.
        lines: 23,
        functions: 13,
        branches: 21,
        statements: 22,
      },
    },
  },
})
