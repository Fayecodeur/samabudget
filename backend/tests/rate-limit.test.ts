import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setup, createUser, snapshot, outbox, PASSWORD } from "./helpers";
import User from "../src/models/User";
import { DEFAULT_LIMITS } from "../src/middlewares/rateLimiters";
import { googleToken, useTestCertificates } from "./googleTokens";

// Limites réelles de l'application.
const request = setup(DEFAULT_LIMITS);
useTestCertificates();

const login = (email: string, password: string, ip?: string) =>
  request("POST", "/auth/login", { body: { email, password }, ...(ip && { ip }) });

describe("Limitation des tentatives", () => {
  it("bloque après 10 échecs sur un compte, même avec le bon mot de passe", async () => {
    await createUser("a@test.io");
    await createUser("b@test.io");
    for (let i = 0; i < 10; i++) {
      assert.equal((await login("a@test.io", "faux-mdp")).status, 400);
    }
    const blocked = await login("A@test.io", PASSWORD);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.token, undefined);
    assert.equal((await login("b@test.io", PASSWORD)).status, 200);
  });

  it("ne compte pas les connexions réussies", async () => {
    await createUser("a@test.io");
    for (let i = 0; i < 15; i++) {
      assert.equal((await login("a@test.io", PASSWORD)).status, 200);
    }
  });

  it("ignore un X-Forwarded-For forgé sans proxy de confiance", async () => {
    await createUser("a@test.io");
    for (let i = 0; i < 10; i++) await login("a@test.io", "faux-mdp", `10.0.0.${i}`);
    assert.equal((await login("a@test.io", "faux-mdp", "10.9.9.9")).status, 429);
  });

  it("limite les inscriptions sans créer de compte au-delà", async () => {
    const register = (i: number) =>
      request("POST", "/auth/register", {
        body: { name: "A", email: `u${i}@test.io`, password: PASSWORD },
      });
    for (let i = 0; i < 10; i++) assert.equal((await register(i)).status, 201);
    assert.equal((await register(10)).status, 429);
    assert.equal(await User.countDocuments(), 10);
  });

  it("limite les e-mails de réinitialisation par adresse", async () => {
    await createUser("a@test.io");
    const forgot = () =>
      request("POST", "/auth/forgot-password", { body: { email: "a@test.io" } });
    for (let i = 0; i < 3; i++) assert.equal((await forgot()).status, 200);
    const before = await snapshot();
    assert.equal((await forgot()).status, 429);
    assert.equal(outbox.length, 3);
    assert.equal(await snapshot(), before);
  });

  it("limite les essais de jetons de réinitialisation", async () => {
    const attempt = () =>
      request("POST", "/auth/reset-password", {
        body: { token: "0".repeat(64), newPassword: PASSWORD },
      });
    for (let i = 0; i < 10; i++) assert.equal((await attempt()).status, 400);
    assert.equal((await attempt()).status, 429);
  });

  it("limite les essais du mot de passe actuel d'une session", async () => {
    const { token } = await createUser("a@test.io");
    const change = (currentPassword: string) =>
      request("PUT", "/users/change-password", {
        token,
        body: { currentPassword, newPassword: "nouveau-secret" },
      });
    for (let i = 0; i < 10; i++) assert.equal((await change("faux-mdp")).status, 400);
    const before = await snapshot();
    assert.equal((await change(PASSWORD)).status, 429);
    assert.equal(await snapshot(), before);
  });

  it("limite toutes les connexions Google, sans bloquer la connexion classique", async () => {
    await createUser("a@test.io");
    const google = (credential: string) =>
      request("POST", "/auth/google", { body: { credential } });
    assert.equal((await google(googleToken())).status, 201);
    for (let i = 0; i < 14; i++) {
      assert.equal((await google(googleToken())).status, 200);
      assert.equal((await google("pas-un-jeton")).status, 400);
    }
    assert.equal((await google(googleToken())).status, 200);
    const blocked = await google(googleToken({ sub: "sub-2", email: "b@gmail.test" }));
    assert.equal(blocked.status, 429);
    assert.equal(await User.countDocuments(), 2);
    assert.equal((await login("a@test.io", PASSWORD)).status, 200);
  });

  it("limite les essais de mot de passe lors d'une association", async () => {
    const { token } = await createUser("a@test.io");
    const link = (currentPassword: string) =>
      request("POST", "/users/google/link", {
        token,
        body: { credential: googleToken(), currentPassword },
      });
    for (let i = 0; i < 10; i++) assert.equal((await link("faux-mdp")).status, 400);
    assert.equal((await link(PASSWORD)).status, 429);
    assert.equal((await User.findOne())?.googleId, undefined);
  });
});
