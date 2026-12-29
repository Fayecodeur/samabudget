// Contrôle en LECTURE SEULE des adresses e-mail enregistrées.
// N'écrit rien dans la base et n'affiche que des compteurs (aucune adresse).
// Usage : node scripts/check-emails.js
const path = require("path");
const dotenv = require("dotenv");
const { MongoClient } = require("mongoose").mongo;

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });

async function main() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI non défini");

  // Pilote brut : aucun modèle chargé, donc aucune création d'index.
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();

  try {
    const users = client.db().collection("users");
    const projection = { _id: 0, email: 1 };
    let total = 0;
    let nonNormalized = 0;
    let nonString = 0;
    const seen = new Map();

    for await (const { email } of users.find({}, { projection })) {
      total++;
      if (typeof email !== "string") {
        nonString++;
        continue;
      }
      const normalized = email.trim().toLowerCase();
      if (normalized !== email) nonNormalized++;
      seen.set(normalized, (seen.get(normalized) || 0) + 1);
    }

    const groups = [...seen.values()].filter((n) => n > 1);

    console.log(`Comptes analysés : ${total}`);
    console.log(`Adresses non normalisées (majuscules ou espaces) : ${nonNormalized}`);
    console.log(`Adresses absentes ou invalides : ${nonString}`);
    console.log(`Groupes de doublons après normalisation : ${groups.length}`);
    console.log(`Comptes concernés par ces doublons : ${groups.reduce((a, b) => a + b, 0)}`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`Contrôle impossible : ${error.name}`);
  process.exit(1);
});
