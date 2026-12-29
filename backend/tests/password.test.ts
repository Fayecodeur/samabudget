import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  setup,
  createUser,
  snapshot,
  outbox,
  mailFailure,
  resetTokenFrom,
  PASSWORD,
} from "./helpers";
import User from "../src/models/User";

const request = setup();
const NEW_PASSWORD = "nouveau-secret";

const forgot = (email: unknown) =>
  request("POST", "/auth/forgot-password", { body: { email } });
const login = (email: string, password: string) =>
  request("POST", "/auth/login", { body: { email, password } });
const profile = (token: string) => request("GET", "/users/profile", { token });

describe("Récupération du mot de passe", () => {
  it("refuse tout ce qui n'est pas une adresse unique", async () => {
    await createUser("victime@test.io");
    const before = await snapshot();
    for (const email of [
      ["victime@test.io", "pirate@test.io"],
      { $ne: null },
      "victime@test.io,pirate@test.io",
      "",
      42,
    ]) {
      assert.equal((await forgot(email)).status, 400, JSON.stringify(email));
    }
    assert.equal(outbox.length, 0);
    assert.equal(await snapshot(), before);
  });

  it("écrit uniquement à l'adresse enregistrée, avec un nom échappé", async () => {
    await createUser("Victime@Test.io", "<img src=x>");
    assert.equal((await forgot(" VICTIME@TEST.IO ")).status, 200);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0]?.to, "Victime@Test.io");
    assert.ok(!outbox[0]?.html.includes("<img"));
  });

  it("répond de la même façon pour un compte inconnu", async () => {
    await createUser("a@test.io");
    const known = await forgot("a@test.io");
    const unknown = await forgot("inconnu@test.io");
    assert.equal(unknown.status, known.status);
    assert.deepEqual(unknown.body, known.body);
    assert.equal(outbox.length, 1);
  });

  it("n'accepte le lien qu'une fois et change bien le mot de passe", async () => {
    await createUser("a@test.io");
    await forgot("a@test.io");
    const token = resetTokenFrom(outbox[0]!);
    const reset = (newPassword: string) =>
      request("POST", "/auth/reset-password", { body: { token, newPassword } });
    assert.equal((await reset("123")).status, 400);
    assert.equal((await reset(NEW_PASSWORD)).status, 200);
    const after = await snapshot();
    assert.equal((await reset("encore-un-autre")).status, 400);
    assert.equal(await snapshot(), after);
    assert.equal((await login("a@test.io", PASSWORD)).status, 400);
    assert.equal((await login("a@test.io", NEW_PASSWORD)).status, 200);
  });

  it("refuse un lien expiré", async () => {
    const { id } = await createUser("a@test.io");
    await forgot("a@test.io");
    await User.updateOne({ _id: id }, { resetPasswordExpires: new Date(0) });
    const before = await snapshot();
    const res = await request("POST", "/auth/reset-password", {
      body: { token: resetTokenFrom(outbox[0]!), newPassword: NEW_PASSWORD },
    });
    assert.equal(res.status, 400);
    assert.equal(await snapshot(), before);
  });

  it("retire le jeton et journalise quand l'envoi est refusé", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const { id } = await createUser("a@test.io");
    mailFailure.name = "validation_error";
    const res = await forgot("a@test.io");
    assert.equal(res.status, 200);
    assert.equal((await User.findById(id))?.resetPasswordToken, undefined);
    assert.match(String(log.mock.calls[0]?.arguments[1]), /validation_error/);
  });

  it("répond 503 à tous quand l'e-mail n'est pas configuré", async (t) => {
    t.mock.method(console, "error", () => {});
    await createUser("a@test.io");
    const url = process.env.FRONTEND_URL;
    delete process.env.FRONTEND_URL;
    try {
      assert.equal((await forgot("a@test.io")).status, 503);
      assert.equal((await forgot("inconnu@test.io")).status, 503);
    } finally {
      process.env.FRONTEND_URL = url;
    }
  });
});

describe("Révocation des JWT", () => {
  it("accepte un ancien jeton sans version tant que rien n'a changé", async () => {
    const { id } = await createUser("a@test.io");
    await User.collection.updateMany({}, { $unset: { tokenVersion: 1 } });
    const legacy = jwt.sign({ id }, process.env.JWT_SECRET!);
    assert.equal((await profile(legacy)).status, 200);
  });

  it("révoque les anciens jetons après un changement de mot de passe", async () => {
    const { id, token } = await createUser("a@test.io");
    const legacy = jwt.sign({ id }, process.env.JWT_SECRET!);
    const res = await request("PUT", "/users/change-password", {
      token,
      body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
    });
    assert.equal(res.status, 200);
    assert.equal((await profile(token)).status, 401);
    assert.equal((await profile(legacy)).status, 401);
    assert.equal((await profile(res.body.token)).status, 200);

    const before = await snapshot();
    const write = await request("POST", "/categories", {
      token,
      body: { name: "x", type: "depense" },
    });
    assert.equal(write.status, 401);
    assert.equal(await snapshot(), before);
  });

  it("ne change rien si le mot de passe actuel est faux", async () => {
    const { token } = await createUser("a@test.io");
    const before = await snapshot();
    const res = await request("PUT", "/users/change-password", {
      token,
      body: { currentPassword: "faux", newPassword: NEW_PASSWORD },
    });
    assert.equal(res.status, 400);
    assert.equal(await snapshot(), before);
    assert.equal((await profile(token)).status, 200);
  });

  it("révoque les jetons après une réinitialisation", async () => {
    const { token } = await createUser("a@test.io");
    await forgot("a@test.io");
    await request("POST", "/auth/reset-password", {
      body: { token: resetTokenFrom(outbox[0]!), newPassword: NEW_PASSWORD },
    });
    assert.equal((await profile(token)).status, 401);
    const session = await login("a@test.io", NEW_PASSWORD);
    assert.equal((await profile(session.body.token)).status, 200);
  });

  it("refuse le jeton d'un compte supprimé ou signé autrement", async () => {
    const { id, token } = await createUser("a@test.io");
    assert.equal((await profile(jwt.sign({ id }, "autre"))).status, 401);
    await User.deleteMany({});
    assert.equal((await profile(token)).status, 401);
  });
});

describe("Changement d'adresse e-mail", () => {
  const update = (token: string, body: unknown) =>
    request("PUT", "/users/profile", { token, body });

  it("exige le mot de passe actuel et une adresse libre", async () => {
    const { token } = await createUser("a@test.io");
    await createUser("pris@test.io");
    const before = await snapshot();
    for (const body of [
      { email: "neuf@test.io" },
      { email: "neuf@test.io", currentPassword: "faux" },
      { email: "PRIS@test.io", currentPassword: PASSWORD },
      { email: ["neuf@test.io"], currentPassword: PASSWORD },
      { password: "x" },
      { tokenVersion: 9 },
    ]) {
      assert.equal((await update(token, body)).status, 400, JSON.stringify(body));
    }
    assert.equal(await snapshot(), before);
  });

  it("change le nom sans mot de passe et ne renvoie aucun secret", async () => {
    const { token } = await createUser("a@test.io");
    const res = await update(token, { name: "Nouveau", email: "a@test.io" });
    assert.equal(res.status, 200);
    assert.equal(res.body.name, "Nouveau");
    assert.equal(res.body.token, undefined);
    const read = await profile(token);
    for (const field of ["password", "resetPasswordToken", "tokenVersion"]) {
      assert.equal(read.body[field], undefined);
      assert.equal(res.body[field], undefined);
    }
  });

  it("change l'adresse, révoque les sessions et l'ancien lien", async () => {
    const { token } = await createUser("a@test.io");
    await forgot("a@test.io");
    const res = await update(token, {
      name: "A",
      email: "Neuf@test.io",
      currentPassword: PASSWORD,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.email, "neuf@test.io");
    assert.equal((await profile(token)).status, 401);
    assert.equal((await profile(res.body.token)).status, 200);
    const reset = await request("POST", "/auth/reset-password", {
      body: { token: resetTokenFrom(outbox[0]!), newPassword: NEW_PASSWORD },
    });
    assert.equal(reset.status, 400);
  });
});
