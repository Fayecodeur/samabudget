import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { setup, createUser, createData, snapshot, PASSWORD } from "./helpers";
import {
  certificates,
  CLIENT_ID,
  googleToken,
  keys,
  now,
  otherKeys,
  useTestCertificates,
} from "./googleTokens";
import User from "../src/models/User";

const request = setup();
useTestCertificates();

beforeEach(() => {
  certificates.failure = null;
  process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
  delete process.env.GOOGLE_SIGNUP_ENABLED;
});

const google = (credential: unknown = googleToken()) =>
  request("POST", "/auth/google", { body: { credential } });

const login = (email: string, password = PASSWORD) =>
  request("POST", "/auth/login", { body: { email, password } });

const profile = (token: string) => request("GET", "/users/profile", { token });

const link = (
  token: string,
  credential = googleToken(),
  currentPassword: unknown = PASSWORD,
) =>
  request("POST", "/users/google/link", {
    token,
    body: { credential, currentPassword },
  });

const unlink = (token: string, currentPassword: unknown = PASSWORD) =>
  request("DELETE", "/users/google/link", { token, body: { currentPassword } });

/** Silence console.error et renvoie tout ce qui y a été écrit. */
const captureErrors = async (action: () => Promise<void>): Promise<string> => {
  const spy = mock.method(console, "error", () => undefined);
  try {
    await action();
    return JSON.stringify(spy.mock.calls.map((call) => call.arguments));
  } finally {
    spy.mock.restore();
  }
};

describe("Vérification du jeton Google", () => {
  const unsigned = () => {
    const [, payload] = googleToken().split(".");
    const header = Buffer.from(
      JSON.stringify({ alg: "none", kid: "cle-de-test" }),
    ).toString("base64url");
    return `${header}.${payload}.`;
  };
  const tampered = () => {
    const [header, , signature] = googleToken().split(".");
    const [, payload] = googleToken({ sub: "sub-victime" }).split(".");
    return `${header}.${payload}.${signature}`;
  };

  const rejected: Record<string, () => unknown> = {
    "signature d'une autre clé": () =>
      googleToken({}, { key: otherKeys.privateKey }),
    "contenu modifié après signature": tampered,
    "clé inconnue": () => googleToken({}, { kid: "autre-cle" }),
    "sans signature (alg none)": unsigned,
    "secret partagé (HS256)": () =>
      googleToken({}, { key: "secret-de-test", algorithm: "HS256" }),
    "autre audience": () =>
      googleToken({ aud: "autre.apps.googleusercontent.com" }),
    "audience absente": () => googleToken({ aud: undefined }),
    "autre émetteur": () => googleToken({ iss: "https://accounts.exemple.com" }),
    "émetteur googleapis.com": () => googleToken({ iss: "googleapis.com" }),
    "jeton expiré": () => googleToken({ iat: now() - 7200, exp: now() - 3600 }),
    "jeton émis dans le futur": () =>
      googleToken({ iat: now() + 3600, exp: now() + 7200 }),
    "adresse non vérifiée": () => googleToken({ email_verified: false }),
    "vérification absente": () => googleToken({ email_verified: undefined }),
    "vérification en texte": () => googleToken({ email_verified: "true" }),
    "sub absent": () => googleToken({ sub: undefined }),
    "sub vide": () => googleToken({ sub: "" }),
    "adresse absente": () => googleToken({ email: undefined }),
    "texte quelconque": () => "pas-un-jeton",
    "valeur vide": () => "",
    "objet MongoDB": () => ({ $ne: null }),
    "valeur trop longue": () => "a".repeat(5000),
  };

  for (const [name, token] of Object.entries(rejected)) {
    it(`refuse : ${name}`, async () => {
      await createUser("classique@test.io");
      const before = await snapshot();
      const response = await google(token());
      assert.equal(response.status, 400);
      assert.equal(response.body.token, undefined);
      assert.equal(await snapshot(), before);
    });
  }

  it("refuse un champ supplémentaire", async () => {
    const response = await request("POST", "/auth/google", {
      body: { credential: googleToken(), googleId: "sub-victime" },
    });
    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  it("accepte les deux émetteurs de Google", async () => {
    assert.equal((await google()).status, 201);
    const response = await google(googleToken({ iss: "accounts.google.com" }));
    assert.equal(response.status, 200);
  });

  it("répond 503 si Google est injoignable ou non configuré", async () => {
    const logs = await captureErrors(async () => {
      certificates.failure = new Error("réseau indisponible");
      assert.equal((await google()).status, 503);
      certificates.failure = null;
      delete process.env.GOOGLE_CLIENT_ID;
      assert.equal((await google()).status, 503);
    });
    assert.match(logs, /réseau indisponible/);
    assert.match(logs, /GOOGLE_CLIENT_ID manquant/);
    assert.equal(await User.countDocuments(), 0);
  });

  it("ne journalise jamais le jeton", async () => {
    const token = googleToken({}, { key: otherKeys.privateKey });
    const logs = await captureErrors(async () => {
      await google(token);
    });
    assert.equal(logs, "[]");
  });
});

describe("POST /auth/google", () => {
  it("crée un compte Google seul, utilisable aussitôt", async () => {
    const response = await google(googleToken({ email: "Awa@Gmail.test" }));
    assert.equal(response.status, 201);
    assert.deepEqual(Object.keys(response.body).sort(), [
      "message",
      "token",
      "user",
    ]);
    assert.equal(response.body.user.email, "awa@gmail.test");
    assert.equal(response.body.user.name, "Awa Google");
    assert.ok(!response.text.includes("sub-1"));

    const stored = await User.findOne().lean();
    assert.equal(stored?.googleId, "sub-1");
    assert.equal(stored?.googleEmail, "awa@gmail.test");
    assert.equal(stored?.password, undefined);

    const me = await profile(response.body.token);
    assert.equal(me.status, 200);
    assert.deepEqual(me.body, {
      _id: response.body.user.id,
      name: "Awa Google",
      email: "awa@gmail.test",
      hasPassword: false,
      googleLinked: true,
      googleEmail: "awa@gmail.test",
    });
  });

  it("donne un nom même si Google n'en fournit pas", async () => {
    const response = await google(googleToken({ name: undefined }));
    assert.equal(response.body.user.name, "awa");
    await User.deleteMany({});
    const long = await google(googleToken({ name: "a".repeat(300) }));
    assert.equal(long.body.user.name.length, 100);
  });

  it("reconnecte par `sub` sans modifier le compte", async () => {
    const first = await google();
    const before = await snapshot();
    const again = await google(
      googleToken({ email: "nouvelle@gmail.test", name: "Autre nom" }),
    );
    assert.equal(again.status, 200);
    assert.deepEqual(again.body.user, first.body.user);
    assert.equal(await snapshot(), before);
  });

  it("refuse en 409 une adresse existante, sans l'associer", async () => {
    await createUser("awa@gmail.test");
    await createUser("Ancien@Gmail.test");
    const before = await snapshot();
    for (const token of [
      googleToken(),
      googleToken({ email: "ancien@gmail.test" }),
    ]) {
      const response = await google(token);
      assert.equal(response.status, 409);
      assert.equal(response.body.token, undefined);
    }
    assert.equal(await snapshot(), before);
    assert.equal((await login("awa@gmail.test")).status, 200);
  });

  it("refuse en 409 l'adresse d'un compte Google déjà associé ailleurs", async () => {
    const { token } = await createUser("a@test.io");
    assert.equal((await link(token)).status, 200);
    const before = await snapshot();
    assert.equal((await google(googleToken({ sub: "sub-2" }))).status, 409);
    assert.equal(await snapshot(), before);
  });

  it("GOOGLE_SIGNUP_ENABLED ne ferme que les inscriptions", async () => {
    assert.equal((await google()).status, 201);
    const other = () =>
      google(googleToken({ sub: "sub-2", email: "b@gmail.test" }));
    for (const value of ["false", "FALSE", "0", "flase"]) {
      process.env.GOOGLE_SIGNUP_ENABLED = value;
      assert.equal((await other()).status, 403);
      assert.equal((await google()).status, 200);
    }
    assert.equal(await User.countDocuments(), 1);
    process.env.GOOGLE_SIGNUP_ENABLED = "true";
    assert.equal((await other()).status, 201);
  });

  it("ne crée qu'un compte pour des demandes simultanées", async () => {
    for (let round = 0; round < 25; round++) {
      const token = googleToken({
        sub: `sub-${round}`,
        email: `u${round}@gmail.test`,
      });
      const responses = await Promise.all(
        Array.from({ length: 6 }, () => google(token)),
      );
      assert.deepEqual(
        responses.filter((r) => r.status !== 200 && r.status !== 201),
        [],
      );
      assert.equal(new Set(responses.map((r) => r.body.user.id)).size, 1);
    }
    assert.equal(await User.countDocuments(), 25);
  });

  it("l'inscription classique reste refusée sur l'adresse d'un compte Google", async () => {
    await google();
    const response = await request("POST", "/auth/register", {
      body: { name: "X", email: "AWA@gmail.test", password: PASSWORD },
    });
    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 1);
    assert.equal((await login("awa@gmail.test")).status, 400);
  });
});

describe("Association d'un compte Google", () => {
  it("associe une adresse différente et garde les deux connexions", async () => {
    const { id, token } = await createUser("a@test.io");
    await createData(id);
    const response = await link(token);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      message: "Compte Google associé avec succès",
      googleEmail: "awa@gmail.test",
    });

    const me = await profile(token);
    assert.equal(me.body.email, "a@test.io");
    assert.equal(me.body.hasPassword, true);
    assert.equal(me.body.googleLinked, true);
    assert.equal(me.body.googleEmail, "awa@gmail.test");
    assert.ok(!me.text.includes("sub-1"));

    assert.equal((await login("a@test.io")).body.user.id, id);
    const session = await google();
    assert.equal(session.status, 200);
    assert.equal(session.body.user.id, id);
    const data = await request("GET", "/transactions", {
      token: session.body.token,
    });
    assert.equal(data.body.transactions.length, 1);
  });

  it("associe un compte Google de même adresse", async () => {
    const { token } = await createUser("awa@gmail.test");
    assert.equal((await google()).status, 409);
    assert.equal((await link(token)).status, 200);
    assert.equal((await google()).status, 200);
  });

  it("exige une session, le bon mot de passe et un jeton valide", async () => {
    const { token } = await createUser("a@test.io");
    const before = await snapshot();
    const anonymous = await request("POST", "/users/google/link", {
      body: { credential: googleToken(), currentPassword: PASSWORD },
    });
    assert.equal(anonymous.status, 401);
    for (const response of [
      await link(token, googleToken(), "faux-mdp"),
      await link(token, googleToken(), ""),
      await link(token, googleToken(), { $ne: null }),
      await link(token, googleToken({}, { key: otherKeys.privateKey })),
      await link(token, googleToken({ email_verified: false })),
      await request("POST", "/users/google/link", {
        token,
        body: { credential: googleToken() },
      }),
    ]) {
      assert.equal(response.status, 400);
    }
    assert.equal(await snapshot(), before);
  });

  it("refuse un compte Google ou une adresse utilisés par un autre compte", async () => {
    await google();
    await createUser("Prise@Gmail.test");
    const { token } = await createUser("a@test.io");
    const before = await snapshot();
    for (const claims of [
      {},
      { email: "libre@gmail.test" },
      { sub: "sub-2" },
      { sub: "sub-3", email: "prise@gmail.test" },
    ]) {
      assert.equal((await link(token, googleToken(claims))).status, 409);
    }
    assert.equal(await snapshot(), before);
  });

  it("refuse de remplacer une association existante", async () => {
    const { token } = await createUser("a@test.io");
    await link(token);
    const before = await snapshot();
    const second = googleToken({ sub: "sub-2", email: "b@gmail.test" });
    assert.equal((await link(token, second)).status, 409);
    assert.equal(await snapshot(), before);
  });

  it("n'associe un même compte Google qu'à un seul de deux comptes", async () => {
    const a = await createUser("a@test.io");
    const b = await createUser("b@test.io");
    const statuses = (
      await Promise.all([link(a.token), link(b.token)])
    ).map((r) => r.status);
    assert.deepEqual(statuses.sort(), [200, 409]);
    assert.equal(await User.countDocuments({ googleId: "sub-1" }), 1);
  });

  it("reste possible quand les inscriptions Google sont fermées", async () => {
    process.env.GOOGLE_SIGNUP_ENABLED = "false";
    const { token } = await createUser("a@test.io");
    assert.equal((await link(token)).status, 200);
  });
});

describe("Dissociation d'un compte Google", () => {
  it("dissocie, garde la session et révoque les autres", async () => {
    const { id, token } = await createUser("a@test.io");
    await link(token);
    const googleSession = (await google()).body.token as string;

    const response = await unlink(token);
    assert.equal(response.status, 200);
    assert.equal((await profile(googleSession)).status, 401);
    const me = await profile(response.body.token);
    assert.equal(me.status, 200);
    assert.equal(me.body.googleLinked, false);
    assert.equal(me.body.googleEmail, undefined);

    const stored = await User.findById(id).lean();
    assert.ok(!("googleId" in stored!) && !("googleEmail" in stored!));
    assert.equal((await login("a@test.io")).status, 200);
    assert.equal((await link(response.body.token)).status, 200);
  });

  it("refuse de laisser un compte sans moyen de connexion", async () => {
    const { token } = (await google()).body;
    const before = await snapshot();
    assert.equal((await unlink(token)).status, 403);
    assert.equal((await unlink(token, "")).status, 403);
    assert.equal(await snapshot(), before);
    assert.equal((await google()).status, 200);
  });

  it("refuse un mauvais mot de passe ou un compte non associé", async () => {
    const { token } = await createUser("a@test.io");
    assert.equal((await unlink(token)).status, 400);
    await link(token);
    const before = await snapshot();
    assert.equal((await unlink(token, "faux-mdp")).status, 400);
    assert.equal((await unlink(token, "")).status, 400);
    assert.equal((await unlink(token, null)).status, 400);
    const anonymous = await request("DELETE", "/users/google/link", {
      body: { currentPassword: PASSWORD },
    });
    assert.equal(anonymous.status, 401);
    assert.equal(await snapshot(), before);
  });

  it("un changement de mot de passe ou d'adresse garde l'association", async () => {
    const { token } = await createUser("a@test.io");
    await link(token);
    const changed = await request("PUT", "/users/change-password", {
      token,
      body: { currentPassword: PASSWORD, newPassword: "nouveau-secret" },
    });
    const moved = await request("PUT", "/users/profile", {
      token: changed.body.token,
      body: { email: "b@test.io", currentPassword: "nouveau-secret" },
    });
    assert.equal(moved.status, 200);
    const session = await google();
    assert.equal(session.status, 200);
    assert.equal(session.body.user.email, "b@test.io");
  });
});
