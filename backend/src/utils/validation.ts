import { HttpError } from "./httpError";

export const CATEGORY_TYPES = ["revenu", "depense"] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

export const PASSWORD_MIN_LENGTH = 6;
// bcrypt ignore tout ce qui dépasse 72 octets.
export const PASSWORD_MAX_BYTES = 72;

const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/;

const invalid = (message: string): never => {
  throw new HttpError(400, message);
};

/** Exige un objet JSON ne contenant que les champs autorisés. */
export const readBody = (
  body: unknown,
  allowed: readonly string[],
): Record<string, unknown> => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return invalid("Corps de requête invalide");
  }
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    return invalid("Champ non autorisé");
  }
  return body as Record<string, unknown>;
};

const readString = (value: unknown, label: string, max: number): string => {
  if (typeof value !== "string" || value.length === 0) {
    return invalid(`${label} : valeur requise`);
  }
  if (value.length > max) {
    return invalid(`${label} : ${max} caractères maximum`);
  }
  return value;
};

export const readText = (value: unknown, label: string, max: number): string => {
  const text = readString(value, label, max).trim();
  return text || invalid(`${label} : valeur requise`);
};

export const normalizeEmail = (email: string): string =>
  email.trim().toLowerCase();

/** Adresse à enregistrer ou à contacter : format vérifié et normalisé. */
export const readEmail = (value: unknown): string => {
  const email = normalizeEmail(readString(value, "Email", 254));
  return EMAIL_PATTERN.test(email) ? email : invalid("Email invalide");
};

/**
 * Identifiant de connexion : pas de contrôle de format, pour ne pas bloquer
 * les comptes créés avant l'ajout de la validation.
 */
export const readLoginEmail = (value: unknown): string =>
  readText(value, "Email", 254);

export const readNewPassword = (value: unknown): string => {
  const password = readString(value, "Mot de passe", PASSWORD_MAX_BYTES);
  if (password.length < PASSWORD_MIN_LENGTH) {
    return invalid(`Mot de passe : ${PASSWORD_MIN_LENGTH} caractères minimum`);
  }
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    return invalid("Mot de passe trop long");
  }
  return password;
};

export const readExistingPassword = (value: unknown): string =>
  readString(value, "Mot de passe", 1024);

export const readObjectId = (value: unknown, label: string): string => {
  if (typeof value !== "string" || !OBJECT_ID_PATTERN.test(value)) {
    return invalid(`${label} : identifiant invalide`);
  }
  return value;
};

export const readCategoryType = (value: unknown): CategoryType => {
  if (!CATEGORY_TYPES.includes(value as CategoryType)) {
    return invalid("Type invalide");
  }
  return value as CategoryType;
};

export const readAmount = (value: unknown): number => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 1e12
  ) {
    return invalid("Montant invalide");
  }
  return value;
};

export const readDate = (value: unknown): Date => {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    return invalid("Date invalide");
  }
  const date = new Date(value);
  const year = date.getUTCFullYear();
  if (Number.isNaN(year) || year < 1900 || year > 2100) {
    return invalid("Date invalide");
  }
  return date;
};

/** Paramètre d'URL : une seule chaîne, jamais un tableau ni un objet. */
export const readQueryString = (
  value: unknown,
  label: string,
  max = 100,
): string => {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > max) {
    return invalid(`${label} : paramètre invalide`);
  }
  return value;
};

export const readQueryInt = (
  value: unknown,
  label: string,
  fallback: number,
  max: number,
): number => {
  const text = readQueryString(value, label, 10);
  if (!text) return fallback;
  const number = Number(text);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    return invalid(`${label} : paramètre invalide`);
  }
  return number;
};

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] as string,
  );
