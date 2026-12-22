import type { Response } from "express";

/** Success envelope: { success: true, data } */
export function ok(res: Response, data: unknown): Response {
  return res.status(200).json({ success: true, data });
}

/** Created envelope with 201. */
export function created(res: Response, data: unknown): Response {
  return res.status(201).json({ success: true, data });
}

/** 204, no body. */
export function noContent(res: Response): Response {
  return res.status(204).end();
}
