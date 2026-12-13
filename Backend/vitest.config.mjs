import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.mjs'],
    globalSetup: ['./test/globalSetup.mjs'],
    // All test files share one mongod. Run them one at a time so that
    // clearDB in one file can't wipe data another file is using.
    fileParallelism: false,
    // Fixed settings for tests, set before config/env.js loads. They win over
    // Backend/.env, because dotenv never overwrites a variable already set,
    // so tests can't send real email or use a real secret.
    env: {
      JWT_SECRET: 'test-only-secret',
      FRONTEND_URL: 'http://localhost:5173',
      BREVO_API_KEY: '',
      EMAIL_USER: '',
      EMAIL_PASS: '',
      // High enough that no test trips the login rate limit by accident;
      // the rate-limit test builds its own app with a small limit.
      AUTH_RATE_LIMIT: '1000',
    },
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
