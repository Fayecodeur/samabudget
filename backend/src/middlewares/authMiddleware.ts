import { Request, Response, NextFunction } from "express";
import User from "../models/User";
import { verifyToken } from "../utils/token";
import { HttpError } from "../utils/httpError";

export interface AuthRequest extends Request {
  userId?: string;
}

export const protect = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.split(" ")[1]
    : undefined;

  if (!token) {
    throw new HttpError(401, "Non autorisé, token manquant");
  }

  const payload = verifyToken(token);
  if (!payload) {
    throw new HttpError(401, "Token invalide");
  }

  // Un compte supprimé ou un mot de passe changé invalide les anciens jetons.
  const user = await User.findById(payload.id).select("tokenVersion").lean();
  if (!user || (user.tokenVersion ?? 0) !== (payload.v ?? 0)) {
    throw new HttpError(401, "Session expirée");
  }

  req.userId = payload.id;
  next();
};
