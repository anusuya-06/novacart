import pino from "pino";
import { env } from "./env";

/** Shared structured logger (silent during tests). */
export const logger = pino({ level: env.isTest ? "silent" : "info" });
