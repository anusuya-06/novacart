import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

const tooMany = () => ({
  success: false,
  error: { message: "Too many requests. Please wait a moment and try again." },
});

/**
 * Global safety net: 500 requests / 15 min / IP.
 * Auth endpoints get a much stricter limiter (see authLimiter).
 * Limits are raised in tests so suites never trip the limiter.
 */
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 100_000 : 500,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json(tooMany()),
});

/** Strict limiter for /api/auth: 10 requests / 15 min / IP (brute-force protection). */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 100_000 : 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) =>
    res.status(429).json({
      success: false,
      error: { message: "Too many authentication attempts. Please try again later." },
    }),
});
