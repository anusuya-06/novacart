import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authLimiter, globalLimiter } from "./middleware/rateLimit";
import adminRoutes from "./routes/admin.routes";
import authRoutes from "./routes/auth.routes";
import cartRoutes from "./routes/cart.routes";
import categoryRoutes from "./routes/category.routes";
import orderRoutes from "./routes/order.routes";
import productRoutes from "./routes/product.routes";

export function createApp(): express.Express {
  const app = express();

  app.disable("x-powered-by");
  // Required for correct client IPs (and therefore rate limiting) behind a proxy.
  app.set("trust proxy", 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // Restricted CORS: only configured origins may use credentials.
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-Requested-With", "Authorization"],
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  if (!env.isTest) {
    app.use(pinoHttp({ logger }));
  }

  app.use(globalLimiter);

  app.get("/api/health", (_req, res) => {
    res.json({ success: true, data: { status: "ok", uptime: Math.round(process.uptime()) } });
  });

  // Apply strict rate limit only to credential endpoints (not /me/logout/profile bootstrap).
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);
  app.use("/api/auth", authRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/categories", categoryRoutes);
  app.use("/api/cart", cartRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/admin", adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
