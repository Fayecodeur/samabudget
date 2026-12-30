import bcrypt from "bcryptjs";
import User from "../models/User";
import { normalizeEmail } from "./validation";

const CASE_INSENSITIVE = { locale: "en", strength: 2 };

/** Faux, sans erreur, pour un compte qui n'a pas de mot de passe. */
export const passwordMatches = async (
  user: { password?: string | null },
  candidate: string,
): Promise<boolean> =>
  Boolean(user.password) && bcrypt.compare(candidate, user.password as string);

/**
 * Retrouve un compte par e-mail, y compris s'il a été enregistré avec des
 * majuscules avant la normalisation. En cas d'ambiguïté, aucun compte.
 */
export const findUserByEmail = async (email: string) => {
  const trimmed = email.trim();
  const normalized = normalizeEmail(email);

  const exact =
    (await User.findOne({ email: trimmed })) ??
    (await User.findOne({ email: normalized }));
  if (exact) return exact;

  const matches = await User.find({ email: normalized })
    .collation(CASE_INSENSITIVE)
    .limit(2);
  return matches.length === 1 ? (matches[0] ?? null) : null;
};

export const isEmailTaken = async (
  email: string,
  exceptUserId?: string,
): Promise<boolean> => {
  const matches = await User.find({ email: normalizeEmail(email) })
    .collation(CASE_INSENSITIVE)
    .select("_id");
  return matches.some((user) => String(user._id) !== exceptUserId);
};

/** Adresse d'un autre compte, ou adresse Google déjà associée à un autre. */
export const isGoogleEmailTaken = async (
  email: string,
  exceptUserId?: string,
): Promise<boolean> => {
  if (await isEmailTaken(email, exceptUserId)) return true;
  const linked = await User.find({ googleEmail: email }).select("_id");
  return linked.some((user) => String(user._id) !== exceptUserId);
};
