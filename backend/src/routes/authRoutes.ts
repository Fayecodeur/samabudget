import { Router } from "express";
import {
  register,
  login,
  forgotPassword,
  resetPassword,
} from "../controllers/authController";
import { googleLogin } from "../controllers/googleController";
import { RateLimiters } from "../middlewares/rateLimiters";

export const createAuthRoutes = (limiters: RateLimiters) => {
  const router = Router();

  router.post("/register", limiters.register, register);
  router.post("/login", limiters.login, login);
  router.post("/google", limiters.google, googleLogin);
  router.post("/forgot-password", limiters.forgotPassword, forgotPassword);
  router.post("/reset-password", limiters.resetPassword, resetPassword);

  return router;
};
