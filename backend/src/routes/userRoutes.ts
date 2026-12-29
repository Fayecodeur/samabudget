import { Router } from "express";
import { protect } from "../middlewares/authMiddleware";
import {
  getProfile,
  updateProfile,
  changePassword,
} from "../controllers/userController";
import { RateLimiters } from "../middlewares/rateLimiters";

export const createUserRoutes = (limiters: RateLimiters) => {
  const router = Router();

  router.use(protect);
  router.get("/profile", getProfile);
  router.put("/profile", limiters.account, updateProfile);
  router.put("/change-password", limiters.account, changePassword);

  return router;
};
