import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    pool: 'forks',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      VITEST: 'true',
      SESSION_SECRET: 'test_session_secret_for_vitest_isolated_runs_32_chars',
      BOOTSTRAP_ENCRYPTION_KEY: 'test_bootstrap_encryption_key_32_chars_long_entropy_here!',
      PLATFORM_ADMIN_EMAIL: 'michelguiveng@gmail.com',
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
    },
  },
});
