import mongoose, { Schema, Document } from "mongoose";

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  /** Identifiant Google (`sub`) ; absent, et jamais null, sans compte Google. */
  googleId?: string;
  /** Adresse du compte Google associé, pour l'affichage dans le profil. */
  googleEmail?: string;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  tokenVersion: number;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    googleId: { type: String },
    googleEmail: { type: String },
    resetPasswordToken: { type: String },
    resetPasswordExpires: { type: Date },
    // Incrémenté pour révoquer les JWT déjà émis (absent = 0).
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// Partiel : seuls les comptes reliés à Google figurent dans l'index.
userSchema.index(
  { googleId: 1 },
  { unique: true, partialFilterExpression: { googleId: { $type: "string" } } },
);

// Un compte doit toujours garder au moins un moyen de connexion.
userSchema.pre("validate", function () {
  if (!this.password && !this.googleId) {
    this.invalidate("password", "Aucun moyen de connexion");
  }
});

export default mongoose.model<IUser>("User", userSchema);
