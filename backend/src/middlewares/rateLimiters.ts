import { Request } from "express";
import { rateLimit, ipKeyGenerator, Options } from "express-rate-limit";
import { AuthRequest } from "./authMiddleware";

const MINUTE = 60 * 1000;

/*
 * Compteurs en mémoire : ils sont propres à chaque instance et repartent à zéro
 * au redémarrage. Avec plusieurs instances, il faudrait un stockage partagé.
 */
export const DEFAULT_LIMITS = {
  loginIp: { limit: 50, windowMs: 15 * MINUTE },
  loginAccount: { limit: 10, windowMs: 15 * MINUTE },
  register: { limit: 10, windowMs: 60 * MINUTE },
  google: { limit: 30, windowMs: 15 * MINUTE },
  forgotIp: { limit: 10, windowMs: 60 * MINUTE },
  forgotAccount: { limit: 3, windowMs: 60 * MINUTE },
  reset: { limit: 10, windowMs: 15 * MINUTE },
  account: { limit: 10, windowMs: 15 * MINUTE },
};

export type RateLimits = typeof DEFAULT_LIMITS;

const clientIp = (req: Request): string => ipKeyGenerator(req.ip ?? "");

const bodyEmail = (req: Request): string => {
  const email: unknown = req.body?.email;
  return typeof email === "string" ? email.trim().toLowerCase().slice(0, 254) : "";
};

export const createRateLimiters = (overrides: Partial<RateLimits> = {}) => {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  const build = (name: keyof RateLimits, options: Partial<Options> = {}) =>
    rateLimit({
      ...limits[name],
      standardHeaders: "draft-8",
      legacyHeaders: false,
      identifier: name,
      message: { message: "Trop de tentatives, veuillez réessayer plus tard" },
      keyGenerator: clientIp,
      ...options,
    });

  // Pour les connexions, seuls les échecs sont comptés.
  const failuresOnly = { skipSuccessfulRequests: true };

  return {
    login: [
      build("loginIp", failuresOnly),
      build("loginAccount", {
        ...failuresOnly,
        keyGenerator: (req) => `${clientIp(req)}|${bodyEmail(req)}`,
      }),
    ],
    register: build("register"),
    // Toutes les demandes comptent : une réussite peut créer un compte.
    google: build("google"),
    forgotPassword: [
      build("forgotIp"),
      // Indépendant de l'IP : empêche de saturer une boîte mail.
      build("forgotAccount", { keyGenerator: (req) => bodyEmail(req) }),
    ],
    resetPassword: build("reset"),
    // Vérifications de mot de passe par un utilisateur connecté.
    account: build("account", {
      ...failuresOnly,
      keyGenerator: (req) => (req as AuthRequest).userId ?? clientIp(req),
    }),
  };
};

export type RateLimiters = ReturnType<typeof createRateLimiters>;
