import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setup, createUser, createData, snapshot, PASSWORD } from "./helpers";
import User from "../src/models/User";

const request = setup();

describe("Entrées malformées", () => {
  it("refuse les inscriptions invalides sans créer de compte", async () => {
    const valid = { name: "A", email: "a@test.io", password: PASSWORD };
    const bodies = [
      { ...valid, email: ["a@test.io"] },
      { ...valid, email: { $ne: null } },
      { ...valid, email: "pas-une-adresse" },
      { ...valid, email: "a@test.io,b@test.io" },
      { ...valid, name: "   " },
      { ...valid, name: "x".repeat(101) },
      { ...valid, password: "123" },
      { ...valid, password: "é".repeat(40) },
      { ...valid, password: 123456 },
      { ...valid, role: "admin" },
      [valid],
    ];
    for (const body of bodies) {
      const res = await request("POST", "/auth/register", { body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal((await request("POST", "/auth/register")).status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  it("refuse les opérateurs MongoDB à la connexion", async () => {
    await createUser("a@test.io");
    for (const email of [{ $ne: null }, ["a@test.io"], { $regex: "." }]) {
      const res = await request("POST", "/auth/login", {
        body: { email, password: PASSWORD },
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.token, undefined);
    }
  });

  it("répond 400 à un JSON mal formé, sans détail interne", async () => {
    const res = await request("POST", "/auth/login", { raw: "{oups" });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { message: "Requête invalide" });
  });

  it("refuse les transactions et catégories invalides sans rien écrire", async () => {
    const { id, token } = await createUser("a@test.io");
    const { categoryId, transactionId } = await createData(id);
    const before = await snapshot();
    const valid = {
      type: "depense",
      amount: 10,
      description: "ok",
      category: categoryId,
      date: "2026-03-01T00:00:00.000Z",
    };
    const invalid = [
      { amount: -5 },
      { amount: 0 },
      { amount: "10" },
      { type: "autre" },
      { description: "" },
      { description: { $gt: "" } },
      { category: "abc" },
      { date: "demain" },
      { date: "1700-01-01" },
      { unknown: 1 },
    ];
    for (const patch of invalid) {
      const post = await request("POST", "/transactions", {
        token,
        body: { ...valid, ...patch },
      });
      assert.equal(post.status, 400, `POST ${JSON.stringify(patch)}`);
      const put = await request("PUT", `/transactions/${transactionId}`, {
        token,
        body: patch,
      });
      assert.equal(put.status, 400, `PUT ${JSON.stringify(patch)}`);
    }
    for (const body of [{ name: "" }, { type: "autre" }, {}]) {
      const res = await request("PUT", `/categories/${categoryId}`, { token, body });
      assert.equal(res.status, 400);
    }
    assert.equal((await request("DELETE", "/transactions/abc", { token })).status, 400);
    assert.equal(await snapshot(), before);
  });

  it("refuse les paramètres de liste invalides", async () => {
    const { token } = await createUser("a@test.io");
    for (const query of [
      "sortBy=password",
      "order=up",
      "page=0",
      "limit=100000",
      "type=x",
      "category=abc",
      "search=a&search=b",
    ]) {
      const res = await request("GET", `/transactions?${query}`, { token });
      assert.equal(res.status, 400, query);
    }
  });

  it("traite les caractères spéciaux de la recherche comme du texte", async () => {
    const { id, token } = await createUser("a@test.io");
    await createData(id, "(promo) [1+1]*");
    await createData(id, "banal");
    for (const [search, total] of [["(", 1], ["[1+1]*", 1], [".*", 0], ["a", 2]] as const) {
      const res = await request(
        "GET",
        `/transactions?search=${encodeURIComponent(search)}&type=&category=`,
        { token },
      );
      assert.equal(res.status, 200, search);
      assert.equal(res.body.total, total, search);
    }
  });
});

describe("E-mails", () => {
  it("normalise à l'inscription et détecte les doublons de casse", async () => {
    const body = { name: "A", email: "  Jean@Test.IO ", password: PASSWORD };
    assert.equal((await request("POST", "/auth/register", { body })).status, 201);
    assert.equal((await User.findOne())?.email, "jean@test.io");
    const again = await request("POST", "/auth/register", {
      body: { ...body, email: "JEAN@test.io" },
    });
    assert.equal(again.status, 400);
    assert.equal(await User.countDocuments(), 1);
  });

  it("laisse se connecter un compte ancien enregistré avec des majuscules", async () => {
    await createUser("Ancien@Test.io");
    for (const email of ["Ancien@Test.io", "ancien@test.io"]) {
      const res = await request("POST", "/auth/login", {
        body: { email, password: PASSWORD },
      });
      assert.equal(res.status, 200, email);
    }
    const res = await request("POST", "/auth/register", {
      body: { name: "B", email: "ancien@test.io", password: PASSWORD },
    });
    assert.equal(res.status, 400);
    // L'adresse enregistrée n'est pas réécrite.
    assert.equal((await User.findOne())?.email, "Ancien@Test.io");
  });
});
