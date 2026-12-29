import { after, before, beforeEach } from "node:test";
import { AddressInfo } from "node:net";
import { Server } from "node:http";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/app";
import { DEFAULT_LIMITS, RateLimits } from "../src/middlewares/rateLimiters";
import { setMailSender, Mail } from "../src/services/mailer";
import { waitForPendingEmails } from "../src/controllers/authController";
import User from "../src/models/User";
import Category from "../src/models/Category";
import Transaction from "../src/models/Transaction";
import { signToken } from "../src/utils/token";

// Valeurs factices : le fichier .env n'est jamais chargé par les tests.
process.env.JWT_SECRET = "secret-de-test";
process.env.FRONTEND_URL = "http://frontend.test";
delete process.env.RESEND_API_KEY;
delete process.env.TRUST_PROXY;
delete process.env.RENDER;

export const PASSWORD = "motdepasse1";

export const outbox: Mail[] = [];
export const mailFailure: { name: string | null } = { name: null };

const noLimits = Object.fromEntries(
  Object.entries(DEFAULT_LIMITS).map(([name, value]) => [
    name,
    { ...value, limit: 10_000 },
  ]),
) as RateLimits;

export const setup = (rateLimits: Partial<RateLimits> = noLimits) => {
  let mongo: MongoMemoryServer;
  let server: Server;
  const context = { url: "" };

  before(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri("tests"));
    await User.init();
    setMailSender(async (mail) => {
      if (mailFailure.name) return { error: { name: mailFailure.name } };
      outbox.push(mail);
      return { error: null };
    });
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Category.deleteMany({}),
      Transaction.deleteMany({}),
    ]);
    outbox.length = 0;
    mailFailure.name = null;
    // Application neuve à chaque test : compteurs de tentatives vierges.
    server?.close();
    server = createApp({ rateLimits }).listen(0);
    context.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });

  after(async () => {
    server?.close();
    setMailSender(undefined);
    await mongoose.disconnect();
    await mongo.stop();
  });

  const request = async (
    method: string,
    path: string,
    options: { token?: string; body?: unknown; raw?: string; ip?: string } = {},
  ) => {
    const headers: Record<string, string> = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.ip) headers["X-Forwarded-For"] = options.ip;
    const payload =
      options.raw ??
      (options.body === undefined ? undefined : JSON.stringify(options.body));
    if (payload !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(context.url + path, {
      method,
      headers,
      ...(payload !== undefined && { body: payload }),
    });
    const text = await response.text();
    await waitForPendingEmails();
    return { status: response.status, body: JSON.parse(text), text };
  };

  return request;
};

export const createUser = async (email: string, name = "Test") => {
  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash(PASSWORD, 4),
  });
  return { user, id: String(user._id), token: signToken(String(user._id)) };
};

export const createData = async (userId: string, label = "A") => {
  const category = await Category.create({
    user: userId,
    name: `Catégorie ${label}`,
    type: "depense",
  });
  const transaction = await Transaction.create({
    user: userId,
    type: "depense",
    amount: 100,
    description: `Achat ${label}`,
    category: category._id,
    date: new Date("2026-03-10"),
  });
  return {
    category,
    categoryId: String(category._id),
    transaction,
    transactionId: String(transaction._id),
  };
};

/** Contenu complet de la base, pour vérifier qu'un refus ne modifie rien. */
export const snapshot = async (): Promise<string> =>
  JSON.stringify(
    await Promise.all(
      [User, Category, Transaction].map((model) =>
        (model as typeof User).find().sort({ _id: 1 }).lean(),
      ),
    ),
  );

export const resetTokenFrom = (mail: Mail): string =>
  /token=([a-f0-9]{64})/.exec(mail.html)?.[1] ?? "";
