import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    name: 'screenlink-core',
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    passWithNoTests: true,
  },
})
