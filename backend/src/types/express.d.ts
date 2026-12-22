import type { Role } from "@prisma/client";

export {};

declare global {
  namespace Express {
    interface Request {
      /** Set by the authenticate middleware. */
      auth?: { userId: number; role: Role; via: "cookie" | "bearer" };
      /** Set by validateQuery middleware (Express 5's req.query is read-only). */
      validatedQuery?: Record<string, unknown>;
    }
  }
}
