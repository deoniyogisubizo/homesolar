import dotenv from "dotenv";
import mongoose from "mongoose";
import { Product } from "../src/models/Product";
dotenv.config({ path: ".env.local" });
async function main() {
  await mongoose.connect(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 15000 });
  console.log("total products:", await Product.countDocuments({}));
  const first = await Product.find({}).select("name").limit(3).lean();
  console.log("natural first 3:", first.map((p) => p.name).join(" | "));
  await mongoose.disconnect();
}
main().catch(async (e) => { console.error(e); await mongoose.disconnect(); process.exit(1); });
