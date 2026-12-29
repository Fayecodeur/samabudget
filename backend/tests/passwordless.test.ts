import { describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import crypto from "crypto";
import {
  setup,
  createUser,
  snapshot,
  outbox,
  PASSWORD,
} from "./helpers";
import User from "../src/models/User";
import { signToken } from "../src/utils/token";

const request = setup();

const GOOGLE_EMAIL = "google@test.io";
const RESET_TOKEN = "a".repeat(64);
const sha256 = (value: string) =>
  crypto.createHash("sha256").update(value).digest("hex");

const createGoogleUser = async (email = GOOGLE_EMAIL, googleId = "sub-1") => {
  const user = await User.create({ name: "Compte Google", email, googleId });
  return { id: String(user._id), token: signToken(String(user._id)) };
};

const login = (email: string, password: string) =>
  request("POST", "/auth/login", { body: { email, password } });

describe("Modèle : googleId et mot de passe facultatif", () => {
  it("crée un index unique limité aux comptes Google", async () => {
    const indexes = await User.collection.indexes();
    const index = indexes.find((i) => i.name === "googleId_1");
    assert.ok(index, "index googleId_1 absent");
    assert.equal(index.unique, true);
    assert.deepEqual(index.partialFilterExpression, {
      googleId: { $type: "string" },
    });
  });

  it("accepte plusieurs comptes sans googleId et refuse un doublon", async () => {
    await createUser("a@test.io");
    await createUser("b@test.io");
    await createGoogleUser("c@test.io", "sub-1");
    await assert.rejects(
      User.create({ name: "D", email: "d@test.io", googleId: "sub-1" }),
      { code: 11000 },
    );
    assert.equal(await User.countDocuments(), 3);
  });

  it("refuse un compte sans aucun moyen de connexion", async () => {
    await assert.rejects(
      User.create({ name: "X", email: "x@test.io" }),
      mongoose.Error.ValidationError,
    );
    assert.equal(await User.countDocuments(), 0);
  });
});

describe("Compte Google seul", () => {
  it("refuse la connexion par mot de passe avec le message habituel", async () => {
    await createGoogleUser();
    const response = await login(GOOGLE_EMAIL, PASSWORD);
    assert.equal(response.status, 400);
    assert.equal(response.body.message, "Email ou mot de passe incorrect");
  });

  it("autorise le nom, refuse l'e-mail et le mot de passe sans rien écrire", async () => {
    const { token } = await createGoogleUser();
    const renamed = await request("PUT", "/users/profile", {
      token,
      body: { name: "Nouveau nom", email: GOOGLE_EMAIL },
    });
    assert.equal(renamed.status, 200);

    const before = await snapshot();
    for (const body of [
      { email: "autre@test.io" },
      { email: "autre@test.io", currentPassword: PASSWORD },
    ]) {
      const response = await request("PUT", "/users/profile", { token, body });
      assert.equal(response.status, 403);
    }
    const password = await request("PUT", "/users/change-password", {
      token,
      body: { currentPassword: PASSWORD, newPassword: "nouveau-secret" },
    });
    assert.equal(password.status, 403);
    assert.equal(await snapshot(), before);
  });

  it("ne reçoit aucun lien et garde la même réponse", async () => {
    await createGoogleUser();
    await createUser("classique@test.io");
    const forgot = (email: string) =>
      request("POST", "/auth/forgot-password", { body: { email } });

    const google = await forgot(GOOGLE_EMAIL);
    assert.equal(outbox.length, 0);
    const classic = await forgot("classique@test.io");
    assert.equal(outbox.length, 1);
    assert.equal(google.status, classic.status);
    assert.equal(google.text, classic.text);
    const stored = await User.findOne({ email: GOOGLE_EMAIL }).lean();
    assert.equal(stored?.resetPasswordToken, undefined);
  });

  it("ne peut pas obtenir un mot de passe avec un jeton de réinitialisation", async () => {
    const { id } = await createGoogleUser();
    await User.updateOne(
      { _id: id },
      {
        resetPasswordToken: sha256(RESET_TOKEN),
        resetPasswordExpires: new Date(Date.now() + 60_000),
      },
    );
    const before = await snapshot();
    const response = await request("POST", "/auth/reset-password", {
      body: { token: RESET_TOKEN, newPassword: "nouveau-secret" },
    });
    assert.equal(response.status, 400);
    assert.equal(await snapshot(), before);
  });

  it("n'expose pas googleId dans le profil", async () => {
    const { token } = await createGoogleUser();
    const response = await request("GET", "/users/profile", { token });
    assert.equal(response.status, 200);
    assert.ok(!response.text.includes("sub-1"));
    assert.ok(!response.text.includes("googleId"));
  });
});

describe("Comptes existants et associés", () => {
  it("un compte enregistré avant ces champs fonctionne comme avant", async () => {
    const { user } = await createUser("Ancien@Test.io");
    // Document tel qu'il existe aujourd'hui : ni googleId ni tokenVersion.
    await User.collection.updateOne(
      { _id: user._id },
      { $unset: { tokenVersion: 1 } },
    );

    const session = await login("ancien@test.io", PASSWORD);
    assert.equal(session.status, 200);
    const token = session.body.token as string;
    assert.equal(
      (await request("GET", "/users/profile", { token })).status,
      200,
    );
    const changed = await request("PUT", "/users/change-password", {
      token,
      body: { currentPassword: PASSWORD, newPassword: "nouveau-secret" },
    });
    assert.equal(changed.status, 200);
    assert.equal((await login("ancien@test.io", "nouveau-secret")).status, 200);
  });

  it("la réinitialisation conserve l'association Google", async () => {
    const { user } = await createUser("lie@test.io");
    await User.updateOne(
      { _id: user._id },
      {
        googleId: "sub-lie",
        resetPasswordToken: sha256(RESET_TOKEN),
        resetPasswordExpires: new Date(Date.now() + 60_000),
      },
    );
    const response = await request("POST", "/auth/reset-password", {
      body: { token: RESET_TOKEN, newPassword: "nouveau-secret" },
    });
    assert.equal(response.status, 200);
    assert.equal((await User.findById(user._id))?.googleId, "sub-lie");
    assert.equal((await login("lie@test.io", "nouveau-secret")).status, 200);
  });
});
