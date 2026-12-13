import "dotenv/config";
import mongoose from "mongoose";
import { app } from "./app";
import { configureMongoDns, getJwtSecret } from "./config";

const port = Number(process.env.PORT || 5000);
const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error("MONGODB_URI must be configured in the backend environment");
  process.exit(1);
}
configureMongoDns();
try {
  getJwtSecret();
} catch {
  console.error("JWT_SECRET must be configured in the backend environment");
  process.exit(1);
}

mongoose.connect(mongoUri)
  .then(() => app.listen(port, () => console.log(`TICKORA API running on port ${port}`)))
  .catch((error: unknown) => {
    console.error("MongoDB connection failed:", error instanceof Error ? error.message : "Unknown connection error");
    process.exit(1);
  });
