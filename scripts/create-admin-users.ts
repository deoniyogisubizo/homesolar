/**
 * Creates the three staff logins: the developer account (structural/technical
 * work), the shopkeeper account (products, stock, orders, customers) and the
 * inventory account (product photo portal only — inventory read/write).
 * Safe to run again — it only creates accounts that do not exist yet and
 * resets the password of an existing account only when --reset is passed.
 *
 * Usage:
 *   npx tsx scripts/create-admin-users.ts            # create missing accounts
 *   npx tsx scripts/create-admin-users.ts --reset    # also reset their passwords
 */
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { AdminUser } from "../src/models/AdminUser";
import type { AdminRole } from "../src/lib/admin/permissions";

dotenv.config({ path: ".env.local" });

/** The inventory account shares the default admin password ("admin123!"). */
const DEFAULT_PASSWORD = "admin123!";

const ACCOUNTS: Array<{ name: string; email: string; role: AdminRole; password: string }> = [
  {
    name: "Developer",
    email: "developer@solarhome.com",
    role: "developer",
    password: "developer125!",
  },
  {
    name: "Shop Admin",
    email: "shop@solarhome.com",
    role: "shop_admin",
    password: "shop125!",
  },
  {
    name: "Inventory",
    email: "inventory@solarhome.com",
    role: "photographer",
    password: DEFAULT_PASSWORD,
  },
];

const reset = process.argv.includes("--reset");

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });

  for (const account of ACCOUNTS) {
    const existing = await AdminUser.findOne({ email: account.email });
    if (!existing) {
      await AdminUser.create({
        name: account.name,
        email: account.email,
        role: account.role,
        passwordHash: await bcrypt.hash(account.password, 12),
        active: true,
        forcePasswordChange: false,
        sessionVersion: 1,
      });
      console.log(`Created ${account.role} account: ${account.email} / ${account.password}`);
      continue;
    }

    if (reset) {
      existing.role = account.role;
      existing.active = true;
      existing.forcePasswordChange = false;
      existing.passwordHash = await bcrypt.hash(account.password, 12);
      // Drop any live sessions so the new password takes effect immediately.
      existing.sessionVersion += 1;
      await existing.save();
      console.log(`Reset ${account.role} account: ${account.email} / ${account.password}`);
      continue;
    }

    console.log(`Already exists (${existing.role}): ${account.email}`);
  }

  const roles = await AdminUser.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]);
  console.log(
    "Admin accounts by role:",
    roles.map((row) => `${row._id}=${row.count}`).join(", ") || "(none)",
  );

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});