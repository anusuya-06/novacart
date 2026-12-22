import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { ApiError } from "../lib/errors";

function toDetails(issues: Array<{ path: PropertyKey[]; message: string }>) {
  return issues.map((i) => ({ path: i.path.map(String).join("."), message: i.message }));
}

/** Validates req.body with the given schema; replaces it with the parsed value. */
export function validateBody(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(ApiError.badRequest("Validation failed", toDetails(result.error.issues)));
      return;
    }
    req.body = result.data;
    next();
  };
}

/** Validates the query string; stores the parsed value on req.validatedQuery. */
export function validateQuery(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(ApiError.badRequest("Validation failed", toDetails(result.error.issues)));
      return;
    }
    req.validatedQuery = result.data as Record<string, unknown>;
    next();
  };
}

/** Validates a route param (e.g. :id) and replaces raw strings with parsed values. */
export function validateParams(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(ApiError.badRequest("Validation failed", toDetails(result.error.issues)));
      return;
    }
    // Mutate in place so handlers reading req.params get parsed (numeric) values.
    Object.assign(req.params, result.data);
    next();
  };
}
