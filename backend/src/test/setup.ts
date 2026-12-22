/**
 * Per-worker test environment. Must run before any app module is imported
 * (setupFiles execute before test file imports).
 */
process.env.NODE_ENV = "test";
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://novacart:novacart_dev_password@localhost:5433/novacart_test?schema=public";
process.env.JWT_SECRET = process.env.JWT_SECRET ?? "test-secret-key-for-vitest-suite-0123456789";
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? "http://localhost:5173";
process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? "false";
