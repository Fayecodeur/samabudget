import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setup, createUser, createData, snapshot } from "./helpers";
import Transaction from "../src/models/Transaction";
import Category from "../src/models/Category";

const request = setup();

const twoAccounts = async () => {
  const alice = await createUser("alice@test.io");
  const bob = await createUser("bob@test.io");
  return {
    alice,
    bob,
    a: await createData(alice.id, "Alice"),
    b: await createData(bob.id, "Bob"),
  };
};

describe("Isolation entre comptes", () => {
  it("interdit de modifier ou supprimer les données d'autrui", async () => {
    const { alice, b } = await twoAccounts();
    const before = await snapshot();
    const attempts: [string, string, unknown?][] = [
      ["PUT", `/transactions/${b.transactionId}`, { amount: 1 }],
      ["DELETE", `/transactions/${b.transactionId}`],
      ["PUT", `/categories/${b.categoryId}`, { name: "piraté" }],
      ["DELETE", `/categories/${b.categoryId}`],
    ];
    for (const [method, path, body] of attempts) {
      const res = await request(method, path, { token: alice.token, body });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
    assert.equal(await snapshot(), before);
  });

  it("ne liste et ne réinitialise que ses propres données", async () => {
    const { alice, b } = await twoAccounts();
    const list = await request("GET", "/transactions", { token: alice.token });
    assert.equal(list.body.total, 1);
    assert.ok(!list.text.includes("Bob"));
    await request("DELETE", "/transactions/reset-all", { token: alice.token });
    assert.equal(await Transaction.countDocuments(), 1);
    assert.ok(await Transaction.exists({ _id: b.transactionId }));
  });

  it("interdit de changer le propriétaire", async () => {
    const { alice, bob, a } = await twoAccounts();
    const before = await snapshot();
    for (const body of [
      { user: bob.id },
      { amount: 5, user: bob.id },
      { $set: { user: bob.id } },
      { "user.id": bob.id },
    ]) {
      for (const path of [
        `/transactions/${a.transactionId}`,
        `/categories/${a.categoryId}`,
      ]) {
        const res = await request("PUT", path, { token: alice.token, body });
        assert.equal(res.status, 400, JSON.stringify(body));
      }
    }
    const post = await request("POST", "/categories", {
      token: alice.token,
      body: { name: "x", type: "depense", user: bob.id },
    });
    assert.equal(post.status, 400);
    assert.equal(await snapshot(), before);
  });

  it("protège aussi le propriétaire au niveau du schéma", async () => {
    const { alice, bob, a } = await twoAccounts();
    await Category.updateOne({ _id: a.categoryId }, { $set: { user: bob.id } });
    assert.equal(String((await Category.findById(a.categoryId))?.user), alice.id);
  });

  it("refuse la catégorie d'un autre compte", async () => {
    const { alice, a, b } = await twoAccounts();
    const before = await snapshot();
    const post = await request("POST", "/transactions", {
      token: alice.token,
      body: {
        type: "depense",
        amount: 5,
        description: "x",
        category: b.categoryId,
        date: "2026-03-01",
      },
    });
    assert.equal(post.status, 400);
    const put = await request("PUT", `/transactions/${a.transactionId}`, {
      token: alice.token,
      body: { category: b.categoryId },
    });
    assert.equal(put.status, 400);
    assert.equal(await snapshot(), before);
  });

  it("n'affiche pas le nom d'une catégorie étrangère déjà enregistrée", async () => {
    const { alice, a, b } = await twoAccounts();
    await Transaction.collection.updateOne(
      { _id: a.transaction._id },
      { $set: { category: b.category._id } },
    );
    const list = await request("GET", "/transactions", { token: alice.token });
    assert.equal(list.body.transactions[0].category, null);
    const stats = await request("GET", "/dashboard/stats", { token: alice.token });
    assert.deepEqual(stats.body.depensesByCategory, { "Sans catégorie": 100 });
  });

  it("accepte toujours les modifications légitimes", async () => {
    const { alice, a } = await twoAccounts();
    const res = await request("PUT", `/transactions/${a.transactionId}`, {
      token: alice.token,
      body: {
        type: "revenu",
        amount: 250.5,
        description: "corrigé",
        category: a.categoryId,
        date: "2026-04-01T00:00:00.000Z",
      },
    });
    assert.equal(res.status, 200);
    assert.equal((await Transaction.findById(a.transactionId))?.amount, 250.5);
  });
});
