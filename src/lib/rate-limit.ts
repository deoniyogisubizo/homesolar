import "server-only";

import { connectToDatabase } from "@/lib/mongodb";
import { RateLimit } from "@/models/RateLimit";

export const DEFAULT_RATE_LIMIT = 5;
export const DEFAULT_RATE_WINDOW_MS = 10 * 60 * 1000;

/**
 * Atomically consumes one token from a database-backed fixed window.
 *
 * The read and write happen in a single findOneAndUpdate pipeline, so two
 * concurrent requests cannot both observe a stale count. Expired buckets are
 * reset in place and the TTL index removes them even if they are never read
 * again. A process restart therefore does not reset the limit.
 */
export async function checkRateLimit(
  key: string,
  limit = DEFAULT_RATE_LIMIT,
  windowMs = DEFAULT_RATE_WINDOW_MS,
): Promise<boolean> {
  if (!key || limit <= 0 || windowMs <= 0) return false;

  await connectToDatabase();
  const now = new Date();
  const nextExpiry = new Date(now.getTime() + windowMs);
  const expired = {
    $or: [
      { $lte: ["$expiresAt", now] },
      { $eq: [{ $type: "$expiresAt" }, "missing"] },
    ],
  };

  const bucket = await RateLimit.findOneAndUpdate(
    { key },
    [
      {
        $set: {
          count: {
            $cond: [expired, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }],
          },
          windowStart: {
            $cond: [expired, now, { $ifNull: ["$windowStart", now] }],
          },
          expiresAt: {
            $cond: [expired, nextExpiry, "$expiresAt"],
          },
        },
      },
    ],
    { upsert: true, new: true, setDefaultsOnInsert: true, updatePipeline: true },
  ).lean();

  return Boolean(bucket && bucket.count <= limit);
}

/** Test-only helper: clear one bucket or every bucket. */
export async function resetRateLimit(key?: string): Promise<void> {
  await connectToDatabase();
  if (key) await RateLimit.deleteOne({ key });
  else await RateLimit.deleteMany({});
}
