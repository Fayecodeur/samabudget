import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import User from "../models/User";
import { sendMail, isMailConfigured } from "../services/mailer";
import {
  findUserByEmail,
  isEmailTaken,
  passwordMatches,
} from "../utils/users";
import { signToken } from "../utils/token";
import { HttpError } from "../utils/httpError";
import {
  readBody,
  readText,
  readEmail,
  readLoginEmail,
  readNewPassword,
  readExistingPassword,
  escapeHtml,
} from "../utils/validation";

const RESET_LIFETIME_MS = 15 * 60 * 1000;

const sha256 = (value: string): string =>
  crypto.createHash("sha256").update(value).digest("hex");

export const register = async (req: Request, res: Response) => {
  const body = readBody(req.body, ["name", "email", "password"]);
  const name = readText(body.name, "Nom", 100);
  const email = readEmail(body.email);
  const password = readNewPassword(body.password);

  if (await isEmailTaken(email)) {
    throw new HttpError(400, "Cet email est déjà utilisé");
  }

  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash(password, 10),
  });

  res.status(201).json({
    message: "Utilisateur créé avec succès",
    user: { id: user._id, name: user.name, email: user.email },
  });
};

export const login = async (req: Request, res: Response) => {
  const body = readBody(req.body, ["email", "password"]);
  const email = readLoginEmail(body.email);
  const password = readExistingPassword(body.password);

  const user = await findUserByEmail(email);
  if (!user || !(await passwordMatches(user, password))) {
    throw new HttpError(400, "Email ou mot de passe incorrect");
  }

  res.status(200).json({
    message: "Connexion réussie",
    token: signToken(String(user._id), user.tokenVersion),
    user: { id: user._id, name: user.name, email: user.email },
  });
};

const sendResetLink = async (email: string): Promise<void> => {
  const user = await findUserByEmail(email);
  // Un compte sans mot de passe ne doit pas pouvoir en obtenir un par e-mail.
  if (!user?.password) return;

  const rawToken = crypto.randomBytes(32).toString("hex");
  const hashedToken = sha256(rawToken);

  await User.updateOne(
    { _id: user._id },
    {
      resetPasswordToken: hashedToken,
      resetPasswordExpires: new Date(Date.now() + RESET_LIFETIME_MS),
    },
  );

  const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${rawToken}`;

  try {
    await sendMail({
      from: "onboarding@resend.dev",
      // Toujours l'adresse enregistrée, jamais la valeur reçue du client.
      to: user.email,
      subject: "Réinitialisation de votre mot de passe - Sama Budget",
      html: `
        <p>Bonjour ${escapeHtml(user.name)},</p>
        <p>Vous avez demandé une réinitialisation de votre mot de passe.</p>
        <p><a href="${escapeHtml(resetUrl)}">Cliquez ici pour réinitialiser votre mot de passe</a></p>
        <p>Ce lien est valable 15 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>
      `,
    });
  } catch (error) {
    // Lien jamais reçu : il ne doit pas rester actif.
    await User.updateOne(
      { _id: user._id, resetPasswordToken: hashedToken },
      { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } },
    );
    throw error;
  }
};

const pendingEmails = new Set<Promise<void>>();

/** Attend la fin des envois lancés en arrière-plan (tests). */
export const waitForPendingEmails = async (): Promise<void> => {
  await Promise.all(pendingEmails);
};

export const forgotPassword = async (req: Request, res: Response) => {
  const body = readBody(req.body, ["email"]);
  const email = readEmail(body.email);

  if (!isMailConfigured()) {
    console.error("E-mail non configuré : RESEND_API_KEY ou FRONTEND_URL manquant");
    throw new HttpError(503, "Service d'e-mail momentanément indisponible");
  }

  /*
   * La réponse part avant la recherche du compte : ni son contenu ni son délai
   * ne révèlent si l'adresse existe. Les échecs d'envoi sont journalisés.
   */
  const job: Promise<void> = sendResetLink(email)
    .catch((error: unknown) => {
      console.error(
        "Réinitialisation non envoyée :",
        error instanceof Error ? error.message : error,
      );
    })
    .finally(() => pendingEmails.delete(job));
  pendingEmails.add(job);

  res.status(200).json({
    message:
      "Si ce compte existe, un email de réinitialisation va être envoyé. S'il n'arrive pas, réessayez plus tard.",
  });
};

export const resetPassword = async (req: Request, res: Response) => {
  const body = readBody(req.body, ["token", "newPassword"]);
  const token = readText(body.token, "Token", 128);
  const newPassword = readNewPassword(body.newPassword);

  // Mise à jour atomique : le lien ne peut servir qu'une fois.
  const user = await User.findOneAndUpdate(
    {
      resetPasswordToken: sha256(token),
      resetPasswordExpires: { $gt: new Date() },
      password: { $type: "string" },
    },
    {
      $set: { password: await bcrypt.hash(newPassword, 10) },
      $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
  );

  if (!user) {
    throw new HttpError(400, "Lien invalide ou expiré");
  }

  res.status(200).json({ message: "Mot de passe réinitialisé avec succès" });
};
