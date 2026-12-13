import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.mjs'],
    globalSetup: ['./test/globalSetup.mjs'],
    // All test files share one mongod. Run them one at a time so that
    // clearDB in one file can't wipe data another file is using.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
