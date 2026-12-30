import { ErrorRequestHandler } from "express";
import { HttpError } from "../utils/httpError";

/** Seule sortie des erreurs : aucun détail interne n'atteint le client. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof HttpError) {
    return res.status(error.status).json({ message: error.message });
  }
  // Erreurs de lecture du corps (JSON mal formé, taille excessive...).
  if (typeof error?.type === "string" && error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ message: "Requête invalide" });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ message: "Données invalides" });
  }
  // Index uniques du schéma : googleId et e-mail.
  if (error?.code === 11000) {
    return error.keyPattern?.googleId
      ? res.status(409).json({ message: "Ce compte Google est déjà utilisé" })
      : res.status(400).json({ message: "Cet email est déjà utilisé" });
  }

  console.error("Erreur serveur :", error);
  return res.status(500).json({ message: "Erreur serveur" });
};
