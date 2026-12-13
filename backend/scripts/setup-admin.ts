import "dotenv/config";
import mongoose from "mongoose";
import { z } from "zod";
import { User } from "../src/models/User";
import { configureMongoDns } from "../src/config";

const credentialsSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8)
});

async function setupAdmin() {
  const credentials = credentialsSchema.parse({
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD
  });
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error("MONGODB_URI must be configured in the backend environment");

  configureMongoDns();
  await mongoose.connect(mongoUri);
  try {
    let user = await User.findOne({ email: credentials.email });
    const legacyAdmin = credentials.email === "admin@tickora.com"
      ? null
      : await User.findOne({ email: "admin@tickora.com" });

    if (user) {
      user.role = "ADMIN";
      user.password = credentials.password;
      await user.save();
    } else if (legacyAdmin) {
      user = legacyAdmin;
      user.email = credentials.email;
      user.password = credentials.password;
      user.role = "ADMIN";
      await user.save();
    } else {
      user = await User.create({
        name: "Tickora Administrator",
        email: credentials.email,
        password: credentials.password,
        role: "ADMIN"
      });
    }

    if (legacyAdmin && user.id !== legacyAdmin.id) {
      legacyAdmin.role = "USER";
      await legacyAdmin.save();
    }
    if (!(await user.comparePassword(credentials.password))) {
      throw new Error("Admin password verification failed");
    }
    console.log("Admin account configured.");
  } finally {
    await mongoose.disconnect();
  }
}

setupAdmin().catch((error: unknown) => {
  console.error("Admin account setup failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
