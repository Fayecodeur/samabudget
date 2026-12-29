import express from "express";
import cors from "cors";
import { createAuthRoutes } from "./routes/authRoutes";
import transactionRoutes from "./routes/transactionRoutes";
import categoryRoutes from "./routes/categoryRoutes";
import dashboardRoutes from "./routes/dashboardRoutes";
import { createUserRoutes } from "./routes/userRoutes";
import { createRateLimiters, RateLimits } from "./middlewares/rateLimiters";
import { errorHandler } from "./middlewares/errorHandler";

/**
 * Nombre de proxys de confiance devant l'application, nécessaire pour connaître
 * l'IP réelle du client. Réglable par TRUST_PROXY ; 1 par défaut sur Render.
 */
const trustedProxies = (): number => {
  const configured = Number.parseInt(process.env.TRUST_PROXY ?? "", 10);
  if (Number.isInteger(configured) && configured >= 0) return configured;
  return process.env.RENDER ? 1 : 0;
};

export const createApp = (options: { rateLimits?: Partial<RateLimits> } = {}) => {
  const app = express();
  const limiters = createRateLimiters(options.rateLimits);

  app.set("trust proxy", trustedProxies());
  app.use(cors());
  app.use(express.json({ limit: "50kb" }));

  app.use("/api/auth", createAuthRoutes(limiters));
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/categories", categoryRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/users", createUserRoutes(limiters));
  app.use(errorHandler);

  return app;
};
