import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env";
import { ApiError, isApiError } from "../lib/errors";

/** 404 for unmatched API routes. */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(ApiError.notFound(`Cannot ${req.method} ${req.path}`));
}

interface PrismaLikeError {
  code?: string;
  meta?: { target?: unknown };
}

/**
 * Centralized error handler — the only place that formats error responses.
 * Shape: { success: false, error: { message, details? } }
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Zod errors that escaped route validation (defensive)
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        message: "Validation failed",
        details: err.issues.map((i) => ({
          path: i.path.map(String).join("."),
          message: i.message,
        })),
      },
    });
    return;
  }

  if (isApiError(err)) {
    res.status(err.status).json({
      success: false,
      error: {
        message: err.message,
        ...(err.details && err.details.length > 0 ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Prisma known errors
  const prismaErr = err as PrismaLikeError;
  if (prismaErr?.code === "P2002") {
    res.status(409).json({
      success: false,
      error: { message: "That value is already taken" },
    });
    return;
  }
  if (prismaErr?.code === "P2025") {
    res.status(404).json({ success: false, error: { message: "Resource not found" } });
    return;
  }

  // Malformed JSON body (body-parser)
  const type = (err as { type?: string })?.type;
  if (type === "entity.parse.failed") {
    res.status(400).json({ success: false, error: { message: "Invalid JSON in request body" } });
    return;
  }
  if (type === "entity.too.large") {
    res.status(413).json({ success: false, error: { message: "Request body too large" } });
    return;
  }

  // Unexpected error — log server-side, never leak internals to the client
  if (!env.isTest || process.env.DEBUG_API === "1") {
    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  }
  res.status(500).json({
    success: false,
    error: { message: "Something went wrong on our end. Please try again." },
  });
}
