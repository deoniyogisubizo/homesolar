#!/usr/bin/env node
import dotenv from "dotenv";
import { spawn } from "node:child_process";

dotenv.config({ path: ".env.test.local" });

process.env.MONGODB_URI = process.env.MONGODB_URI_TEST;
process.env.NODE_ENV = "production";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

const port = "3000";

const child = spawn("npm", ["run", "start", "--", "-p", port], {
  cwd: process.cwd(),
  env: process.env,
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 0));