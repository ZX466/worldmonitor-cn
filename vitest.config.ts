import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Exclude node --test .mjs files (use `npm run test:sidecar` for those)
    exclude: [
      'api/**/*.test.mjs',
      'src-tauri/**/*.test.mjs',
      'scripts/**/*.test.mjs',
      'tests/**/*.test.mjs',
      '**/node_modules/**',
      '**/dist/**',
    ],
  },
})
