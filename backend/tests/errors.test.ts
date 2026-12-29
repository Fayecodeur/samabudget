import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setup, createUser, createData, snapshot, PASSWORD } from "./helpers";
import User from "../src/models/User";
import Transaction from "../src/models/Transaction";

const request = setup();
const secret = "mongodb://admin:motdepasse@interne:27017";

describe("Erreurs serveur", () => {
  it("masque le détail sur les routes publiques et protégées", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const { token } = await createUser("a@test.io");
    t.mock.method(User, "findOne", () => {
      throw new Error(secret);
    });
    t.mock.method(Transaction, "find", () => {
      throw new Error(secret);
    });
    for (const res of [
      await request("POST", "/auth/login", {
        body: { email: "a@test.io", password: PASSWORD },
      }),
      await request("GET", "/transactions", { token }),
      await request("GET", "/dashboard/stats", { token }),
    ]) {
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { message: "Erreur serveur" });
    }
    assert.equal(log.mock.callCount(), 3);
  });

  it("répond 500, et non 401, si la base est indisponible à l'authentification", async (t) => {
    t.mock.method(console, "error", () => {});
    const { id, token } = await createUser("a@test.io");
    const { transactionId } = await createData(id);
    const before = await snapshot();
    const mocked = t.mock.method(User, "findById", () => {
      throw new Error(secret);
    });
    const res = await request("DELETE", `/transactions/${transactionId}`, { token });
    mocked.mock.restore();
    assert.equal(res.status, 500);
    assert.ok(!res.text.includes("interne"));
    assert.equal(await snapshot(), before);
  });
});
