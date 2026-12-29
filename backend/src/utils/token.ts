import jwt from "jsonwebtoken";

export interface TokenPayload {
  id: string;
  /** Version du jeton ; absente des jetons émis avant son introduction. */
  v?: number;
}

const getSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET non défini");
  return secret;
};

export const signToken = (userId: string, tokenVersion = 0): string =>
  jwt.sign({ id: userId, v: tokenVersion }, getSecret(), {
    algorithm: "HS256",
    expiresIn: "24h",
  });

/** Renvoie null si le jeton est invalide ou expiré. */
export const verifyToken = (token: string): TokenPayload | null => {
  const secret = getSecret();
  try {
    return jwt.verify(token, secret, {
      algorithms: ["HS256"],
    }) as unknown as TokenPayload;
  } catch {
    return null;
  }
};
