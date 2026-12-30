import { Request, Response } from "express";
import User, { IUser } from "../models/User";
import { AuthRequest } from "../middlewares/authMiddleware";
import { GoogleIdentity, verifyGoogleToken } from "../services/googleVerifier";
import { isGoogleEmailTaken, passwordMatches } from "../utils/users";
import { signToken } from "../utils/token";
import { HttpError } from "../utils/httpError";
import { readBody, readExistingPassword, readText } from "../utils/validation";

const notFound = () => new HttpError(404, "Utilisateur non trouvé");
const emailTaken = () =>
  new HttpError(
    409,
    "Cette adresse est déjà utilisée par un compte Sama Budget. Connectez-vous avec votre mot de passe, puis associez Google depuis votre profil.",
  );
const alreadyLinked = () =>
  new HttpError(409, "Votre compte est déjà associé à un compte Google");

const readCredential = (value: unknown): string =>
  readText(value, "Jeton Google", 4096);

/**
 * Toute valeur autre que vide ou "true" ferme les inscriptions : une faute de
 * frappe ne doit pas les laisser ouvertes. Les connexions restent possibles.
 */
const isSignupEnabled = (): boolean =>
  ["", "true"].includes(
    (process.env.GOOGLE_SIGNUP_ENABLED ?? "").trim().toLowerCase(),
  );

/**
 * Adresse déjà prise : soit une demande simultanée (double clic) vient de créer
 * ce même compte Google, soit l'adresse appartient à un autre compte.
 */
const findSimultaneousAccount = async (googleId: string) => {
  const user = await User.findOne({ googleId });
  if (!user) throw emailTaken();
  return user;
};

const createAccount = async ({ googleId, email, name }: GoogleIdentity) => {
  try {
    return await User.create({ name, email, googleId, googleEmail: email });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return findSimultaneousAccount(googleId);
  }
};

const sendSession = (
  res: Response,
  status: number,
  message: string,
  user: IUser,
) =>
  res.status(status).json({
    message,
    token: signToken(String(user._id), user.tokenVersion),
    user: { id: user._id, name: user.name, email: user.email },
  });

/** Connexion, ou création d'un compte si le compte Google est inconnu. */
export const googleLogin = async (req: Request, res: Response) => {
  const body = readBody(req.body, ["credential"]);
  const identity = await verifyGoogleToken(readCredential(body.credential));

  const user = await User.findOne({ googleId: identity.googleId });
  if (user) return sendSession(res, 200, "Connexion réussie", user);

  // Jamais d'association automatique, même si l'adresse correspond.
  if (await isGoogleEmailTaken(identity.email)) {
    const existing = await findSimultaneousAccount(identity.googleId);
    return sendSession(res, 200, "Connexion réussie", existing);
  }
  if (!isSignupEnabled()) {
    throw new HttpError(
      403,
      "Les inscriptions avec Google sont momentanément fermées",
    );
  }

  const created = await createAccount(identity);
  return sendSession(res, 201, "Compte créé avec Google", created);
};

/** Association par un utilisateur connecté : mot de passe et jeton Google. */
export const linkGoogle = async (req: AuthRequest, res: Response) => {
  const body = readBody(req.body, ["credential", "currentPassword"]);
  const credential = readCredential(body.credential);

  const user = await User.findById(req.userId);
  if (!user) throw notFound();
  if (user.googleId) throw alreadyLinked();

  const currentPassword = readExistingPassword(body.currentPassword);
  if (!user.password || !(await passwordMatches(user, currentPassword))) {
    throw new HttpError(400, "Mot de passe actuel incorrect");
  }

  const { googleId, email } = await verifyGoogleToken(credential);
  if (
    (await User.exists({ googleId })) ||
    (await isGoogleEmailTaken(email, req.userId))
  ) {
    throw new HttpError(
      409,
      "Ce compte Google est déjà utilisé par un autre compte Sama Budget",
    );
  }

  // Sans effet si le compte a changé depuis la vérification du mot de passe.
  const { modifiedCount } = await User.updateOne(
    {
      _id: user._id,
      password: user.password,
      googleId: { $exists: false },
    },
    { $set: { googleId, googleEmail: email } },
  );
  if (modifiedCount !== 1) {
    throw new HttpError(409, "Votre compte vient d'être modifié, réessayez");
  }

  res.status(200).json({
    message: "Compte Google associé avec succès",
    googleEmail: email,
  });
};

export const unlinkGoogle = async (req: AuthRequest, res: Response) => {
  const body = readBody(req.body, ["currentPassword"]);

  const user = await User.findById(req.userId);
  if (!user) throw notFound();
  if (!user.googleId) {
    throw new HttpError(400, "Aucun compte Google n'est associé");
  }
  if (!user.password) {
    throw new HttpError(
      403,
      "Google est votre seul moyen de connexion : il ne peut pas être dissocié",
    );
  }

  const currentPassword = readExistingPassword(body.currentPassword);
  if (!(await passwordMatches(user, currentPassword))) {
    throw new HttpError(400, "Mot de passe actuel incorrect");
  }

  // Le filtre garantit qu'un mot de passe existe toujours. Les sessions
  // ouvertes avec Google sont révoquées ; la session courante continue.
  const updated = await User.findOneAndUpdate(
    { _id: user._id, password: user.password, googleId: user.googleId },
    { $unset: { googleId: 1, googleEmail: 1 }, $inc: { tokenVersion: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new HttpError(409, "Votre compte vient d'être modifié, réessayez");
  }

  res.status(200).json({
    message: "Compte Google dissocié avec succès",
    token: signToken(String(updated._id), updated.tokenVersion),
  });
};
