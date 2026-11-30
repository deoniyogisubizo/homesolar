import "server-only";

import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Product } from "@/models/Product";
import { Review } from "@/models/Review";

export type RatingSummary = {
  count: number;
  average: number;
};

export async function getApprovedRatingSummary(
  productId: string | Types.ObjectId,
): Promise<RatingSummary> {
  await connectToDatabase();
  const id = typeof productId === "string" ? new Types.ObjectId(productId) : productId;
  const [summary] = await Review.aggregate<{ count: number; average: number }>([
    { $match: { productId: id, status: "approved" } },
    { $group: { _id: null, count: { $sum: 1 }, average: { $avg: "$rating" } } },
  ]);
  return {
    count: summary?.count ?? 0,
    average: summary?.average ?? 0,
  };
}

/**
 * Recomputes a product rating from approved reviews only. Incremental updates
 * drift when a review is rejected, deleted, or retried, so every mutation
 * rebuilds the aggregate from the source of truth.
 */
export async function recomputeProductRating(
  productId: string | Types.ObjectId,
): Promise<RatingSummary> {
  const summary = await getApprovedRatingSummary(productId);
  const average = summary.count ? Math.round(summary.average * 10) / 10 : 0;

  await Product.updateOne(
    { _id: productId },
    {
      $set: {
        ratingAverage: average,
        ratingCount: summary.count,
        reviewCount: summary.count,
        rating: average,
      },
    },
  );

  return { count: summary.count, average };
}
