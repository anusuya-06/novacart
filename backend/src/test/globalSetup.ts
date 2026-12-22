/**
 * Runs once before the whole test suite.
 * Ensures the dedicated test database exists, is reset, schema-pushed and seeded.
 */
import { execSync } from "child_process";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://novacart:novacart_dev_password@localhost:5433/novacart_test?schema=public";

export default function setup(): void {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.JWT_SECRET = "test-secret-key-for-vitest-suite-0123456789";
  process.env.CORS_ORIGINS = "http://localhost:5173";
  process.env.COOKIE_SECURE = "false";

  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL, NODE_ENV: "test" };

  // Recreate the schema from scratch for a deterministic suite.
  execSync("npx prisma db push --force-reset --skip-generate", {
    env,
    stdio: "inherit",
    cwd: process.cwd(),
  });

  // Seed fixtures (products, categories, demo customer, orders).
  execSync("npx tsx prisma/seed.ts", {
    env,
    stdio: "inherit",
    cwd: process.cwd(),
  });
}
