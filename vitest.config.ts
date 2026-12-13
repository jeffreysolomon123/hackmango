import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'src/diagrams/**/*.test.ts', 'src/lib/**/*.test.ts'],
    environment: 'node',
    testTimeout: 15_000,
  },
})
