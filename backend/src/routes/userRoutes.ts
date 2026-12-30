import { Router } from "express";
import { protect } from "../middlewares/authMiddleware";
import {
  getProfile,
  updateProfile,
  changePassword,
} from "../controllers/userController";
import { linkGoogle, unlinkGoogle } from "../controllers/googleController";
import { RateLimiters } from "../middlewares/rateLimiters";

export const createUserRoutes = (limiters: RateLimiters) => {
  const router = Router();

  router.use(protect);
  router.get("/profile", getProfile);
  router.put("/profile", limiters.account, updateProfile);
  router.put("/change-password", limiters.account, changePassword);
  router.post("/google/link", limiters.account, linkGoogle);
  router.delete("/google/link", limiters.account, unlinkGoogle);

  return router;
};
