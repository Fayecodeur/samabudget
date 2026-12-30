import { Response } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User";
import { AuthRequest } from "../middlewares/authMiddleware";
import { isEmailTaken, passwordMatches } from "../utils/users";
import { signToken } from "../utils/token";
import { HttpError } from "../utils/httpError";
import {
  readBody,
  readText,
  readEmail,
  readLoginEmail,
  readNewPassword,
  readExistingPassword,
  normalizeEmail,
} from "../utils/validation";

const notFound = () => new HttpError(404, "Utilisateur non trouvé");

export const getProfile = async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.userId).lean();
  if (!user) throw notFound();

  // Liste explicite : ni le mot de passe haché ni googleId ne sortent d'ici.
  res.status(200).json({
    _id: user._id,
    name: user.name,
    email: user.email,
    hasPassword: Boolean(user.password),
    googleLinked: Boolean(user.googleId),
    googleEmail: user.googleEmail,
  });
};

export const updateProfile = async (req: AuthRequest, res: Response) => {
  const body = readBody(req.body, ["name", "email", "currentPassword"]);

  const user = await User.findById(req.userId);
  if (!user) throw notFound();

  const changes: { name?: string; email?: string } = {};
  if (body.name !== undefined) {
    changes.name = readText(body.name, "Nom", 100);
  }

  const emailChanged =
    body.email !== undefined &&
    normalizeEmail(readLoginEmail(body.email)) !== normalizeEmail(user.email);

  if (emailChanged) {
    if (!user.password) {
      throw new HttpError(
        403,
        "Compte Google : l'adresse email ne peut pas être modifiée",
      );
    }
    const email = readEmail(body.email);
    if (body.currentPassword === undefined || body.currentPassword === "") {
      throw new HttpError(
        400,
        "Mot de passe actuel requis pour changer l'adresse email",
      );
    }
    const password = readExistingPassword(body.currentPassword);
    if (!(await passwordMatches(user, password))) {
      throw new HttpError(400, "Mot de passe actuel incorrect");
    }
    if (await isEmailTaken(email, req.userId)) {
      throw new HttpError(400, "Cet email est déjà utilisé");
    }
    changes.email = email;
  }

  // Nouvelle adresse : les autres sessions et les liens envoyés à l'ancienne
  // adresse cessent d'être valables.
  const updated = await User.findByIdAndUpdate(
    req.userId,
    {
      $set: changes,
      ...(emailChanged && {
        $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
        $inc: { tokenVersion: 1 },
      }),
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!updated) throw notFound();

  res.status(200).json({
    _id: updated._id,
    name: updated.name,
    email: updated.email,
    ...(emailChanged && {
      token: signToken(String(updated._id), updated.tokenVersion),
    }),
  });
};

export const changePassword = async (req: AuthRequest, res: Response) => {
  const body = readBody(req.body, ["currentPassword", "newPassword"]);

  const user = await User.findById(req.userId);
  if (!user) throw notFound();
  if (!user.password) {
    throw new HttpError(403, "Compte Google : aucun mot de passe à modifier");
  }

  const currentPassword = readExistingPassword(body.currentPassword);
  const newPassword = readNewPassword(body.newPassword);

  if (!(await passwordMatches(user, currentPassword))) {
    throw new HttpError(400, "Mot de passe actuel incorrect");
  }

  const updated = await User.findByIdAndUpdate(
    req.userId,
    {
      $set: { password: await bcrypt.hash(newPassword, 10) },
      $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: "after" },
  );
  if (!updated) throw notFound();

  // La session courante reçoit un jeton à jour ; les autres sont révoquées.
  res.status(200).json({
    message: "Mot de passe modifié avec succès",
    token: signToken(String(updated._id), updated.tokenVersion),
  });
};
