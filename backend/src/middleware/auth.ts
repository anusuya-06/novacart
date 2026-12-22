import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { ApiError } from "../lib/errors";

const COOKIE_NAME = "novacart_token";

interface TokenPayload {
  sub: number;
  role: "USER" | "ADMIN";
}

export function signToken(userId: number, role: "USER" | "ADMIN"): string {
  return jwt.sign({ sub: userId, role }, env.JWT_SECRET, { expiresIn: "7d" });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.COOKIE_SECURE,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.COOKIE_SECURE,
    path: "/",
  });
}

function extractToken(req: Request): { token: string; via: "cookie" | "bearer" } | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    return { token: header.slice(7), via: "bearer" };
  }
  const cookie = req.cookies?.[COOKIE_NAME];
  if (typeof cookie === "string" && cookie.length > 0) {
    return { token: cookie, via: "cookie" };
  }
  return null;
}

/** Requires a valid JWT (httpOnly cookie or Authorization bearer). */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const found = extractToken(req);
  if (!found) {
    next(ApiError.unauthorized("You need to sign in to continue"));
    return;
  }
  try {
    const payload = jwt.verify(found.token, env.JWT_SECRET) as unknown as TokenPayload;
    if (typeof payload.sub !== "number") {
      next(ApiError.unauthorized("Invalid session"));
      return;
    }
    req.auth = { userId: payload.sub, role: payload.role, via: found.via };
    next();
  } catch {
    next(ApiError.unauthorized("Your session has expired, please sign in again"));
  }
}

/** ADMIN-only guard (use after authenticate). */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.auth?.role !== "ADMIN") {
    next(ApiError.forbidden("Admin access required"));
    return;
  }
  next();
}

/**
 * CSRF protection for cookie-authenticated state-changing requests:
 * browsers cannot set custom headers cross-site, so requiring
 * X-Requested-With: XMLHttpRequest blocks cross-origin form posts.
 * Bearer-token requests (Postman/tests) are exempt.
 */
export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  if (req.auth?.via === "bearer") {
    next();
    return;
  }
  const header = req.headers["x-requested-with"];
  if (typeof header === "string" && header.toLowerCase() === "xmlhttprequest") {
    next();
    return;
  }
  next(ApiError.forbidden("Missing X-Requested-With: XMLHttpRequest header"));
}
