/*
 * Backend de développement relié à un MongoDB temporaire en mémoire.
 * Le fichier .env n'est jamais lu : la base de production ne peut pas être
 * touchée et aucun e-mail ne peut partir. Les données disparaissent à l'arrêt.
 */
const crypto = require("crypto");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
require("../tests/register.js");

const PORT = 5000;

process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
process.env.FRONTEND_URL = "http://localhost:4200";
delete process.env.RESEND_API_KEY;
// Identifiant public, le même que dans le frontend : ce n'est pas un secret.
process.env.GOOGLE_CLIENT_ID ??=
  "265654604780-o9j2ph1okl3hv5lkd5jg5mteoto5l3jb.apps.googleusercontent.com";

const main = async () => {
  const mongo = await MongoMemoryServer.create();
  const stop = async (code) => {
    await mongoose.disconnect();
    await mongo.stop();
    process.exit(code);
  };

  await mongoose.connect(mongo.getUri("sama-budget-dev"));
  const { createApp } = require("../src/app");
  createApp()
    .listen(PORT)
    .on("listening", () =>
      console.log(
        `Backend local : http://localhost:${PORT} (MongoDB temporaire, Ctrl+C pour arrêter)`,
      ),
    )
    .on("error", (error) => {
      console.error(`Démarrage impossible : ${error.message}`);
      void stop(1);
    });

  process.on("SIGINT", () => void stop(0));
  process.on("SIGTERM", () => void stop(0));
};

main().catch((error) => {
  console.error("Démarrage impossible :", error);
  process.exit(1);
});
