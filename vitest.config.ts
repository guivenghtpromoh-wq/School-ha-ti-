import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      VITEST: 'true',
      SESSION_SECRET: 'test_session_secret_for_vitest_isolated_runs_32_chars',
      PLATFORM_ADMIN_EMAIL: 'michelguiveng@gmail.com',
    },
  },
});
