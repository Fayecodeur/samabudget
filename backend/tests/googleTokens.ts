import { generateKeyPairSync } from "node:crypto";
import { after, before } from "node:test";
import jwt from "jsonwebtoken";
import { googleClient } from "../src/services/googleVerifier";

export const CLIENT_ID = "client-de-test.apps.googleusercontent.com";
const KEY_ID = "cle-de-test";

const newKeys = () =>
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

export const keys = newKeys();
export const otherKeys = newKeys();

export const certificates: { failure: Error | null } = { failure: null };

/**
 * Remplace uniquement le téléchargement des certificats de Google : signature,
 * audience, émetteur et expiration passent par le vrai code de vérification.
 */
export const useTestCertificates = () => {
  const original = googleClient.getFederatedSignonCertsAsync;
  before(() => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    googleClient.getFederatedSignonCertsAsync = async () => {
      if (certificates.failure) throw certificates.failure;
      return { certs: { [KEY_ID]: keys.publicKey } } as unknown as Awaited<
        ReturnType<typeof original>
      >;
    };
  });
  after(() => {
    googleClient.getFederatedSignonCertsAsync = original;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_SIGNUP_ENABLED;
  });
};

export const now = () => Math.floor(Date.now() / 1000);

/** Jeton au format de Google ; `undefined` retire un champ. */
export const googleToken = (
  claims: Record<string, unknown> = {},
  signing: { key?: string; kid?: string; algorithm?: jwt.Algorithm } = {},
): string => {
  const payload = {
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "sub-1",
    email: "awa@gmail.test",
    email_verified: true,
    name: "Awa Google",
    iat: now(),
    exp: now() + 3600,
    ...claims,
  };
  return jwt.sign(
    JSON.parse(JSON.stringify(payload)),
    signing.key ?? keys.privateKey,
    {
      algorithm: signing.algorithm ?? "RS256",
      keyid: signing.kid ?? KEY_ID,
    },
  );
};
