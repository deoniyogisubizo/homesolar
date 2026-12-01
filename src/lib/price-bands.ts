import { connectToDatabase } from "@/lib/mongodb";
import { Product } from "@/models/Product";

/**
 * Catalogue price tiers.
 *
 * Every amount the app persists is denominated in the store currency (RWF), so
 * price thresholds compare directly against raw product prices and must never
 * be scaled by an exchange rate.
 *
 * The catalogue mixes two very different segments - electronic components
 * (hundreds of RWF) and solar hardware (hundreds of thousands of RWF) - so a
 * fixed threshold would put the whole catalogue in one bucket. The tier
 * boundaries are therefore derived from the live price distribution, which
 * keeps them meaningful whatever the catalogue contains.
 */
export type PriceTiers = {
  /** Upper bound of the budget tier, in store currency. */
  budget: number;
  /** Upper bound of the mid-range tier, in store currency. */
  mid: number;
};

/**
 * Computes the budget/mid/premium boundaries from the live catalogue using the
 * 33rd and 66th price percentiles.
 */
export async function cataloguePriceTiers(): Promise<PriceTiers> {
  await connectToDatabase();

  const [row] = await Product.aggregate<{ percentiles: number[] }>([
    { $match: { publishStatus: { $ne: "archived" } } },
    { $project: { price: 1 } },
    {
      $group: {
        _id: null,
        percentiles: {
          $percentile: { input: "$price", p: [0.33, 0.66], method: "approximate" },
        },
      },
    },
  ]);

  const budget = Math.max(0, Math.round(row?.percentiles?.[0] ?? 0));
  const mid = Math.max(budget, Math.round(row?.percentiles?.[1] ?? budget));

  return { budget, mid };
}
