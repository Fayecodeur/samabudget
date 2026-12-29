import dotenv from "dotenv";
import { connectDB } from "./config/db";
import { createApp } from "./app";

dotenv.config();

const app = createApp();
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Serveur démarré sur le port ${PORT}`);
  });
});
