import { OAuth2Client } from "google-auth-library";
import { HttpError } from "../utils/httpError";
import { readEmail } from "../utils/validation";

export interface GoogleIdentity {
  /** `sub` : seul identifiant stable d'un compte Google. */
  googleId: string;
  email: string;
  name: string;
}

/** Les tests n'en remplacent que la récupération des certificats de Google. */
export const googleClient = new OAuth2Client({
  issuers: ["accounts.google.com", "https://accounts.google.com"],
  transporterOptions: { timeout: 10_000 },
});

const unavailable = () =>
  new HttpError(503, "Connexion Google momentanément indisponible");

// Jamais 401 : le frontend y verrait une session expirée.
const invalidToken = () =>
  new HttpError(400, "Connexion Google invalide ou expirée, veuillez réessayer");

/** Vérifie signature, audience, émetteur, expiration et adresse confirmée. */
export const verifyGoogleToken = async (
  idToken: string,
): Promise<GoogleIdentity> => {
  const audience = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!audience) {
    console.error("Connexion Google non configurée : GOOGLE_CLIENT_ID manquant");
    throw unavailable();
  }

  // Appelé d'abord (résultat mis en cache) pour distinguer une panne d'accès
  // à Google d'un jeton refusé.
  try {
    await googleClient.getFederatedSignonCertsAsync();
  } catch (error) {
    console.error(
      "Certificats Google inaccessibles :",
      error instanceof Error ? error.message : "erreur inconnue",
    );
    throw unavailable();
  }

  // L'erreur d'origine n'est pas journalisée : elle peut contenir le jeton.
  const payload = await googleClient
    .verifyIdToken({ idToken, audience })
    .then((ticket) => ticket.getPayload())
    .catch(() => undefined);
  if (!payload || typeof payload.sub !== "string" || !payload.sub) {
    throw invalidToken();
  }
  if (payload.email_verified !== true) {
    throw new HttpError(400, "Adresse Google non vérifiée");
  }

  const email = readEmail(payload.email);
  const name =
    typeof payload.name === "string" ? payload.name.trim().slice(0, 100) : "";

  return {
    googleId: payload.sub,
    email,
    name: name || email.split("@")[0]!.slice(0, 100),
  };
};
