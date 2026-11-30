import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SolarCalculator } from "@/components/tools/SolarCalculator";
import { getSetting } from "@/lib/admin/settings";

export const metadata: Metadata = {
  title: "Solar Calculator",
  robots: { index: false, follow: false },
};

export default async function SolarCalculatorPage() {
  const personalization = await getSetting("personalization");

  if (!personalization.solarCalculator.enabled) {
    notFound();
  }

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] text-muted">
        <Link href="/" className="hover:text-navy">Home</Link>
        <span>/</span>
        <span className="text-ink">Tools</span>
        <span>/</span>
        <span className="text-ink">Solar Calculator</span>
      </nav>

      <h1 className="mt-6 text-[26px] font-semibold tracking-[-0.03em] text-ink sm:text-[34px]">Solar system calculator</h1>
      <p className="mt-2 text-[13px] text-muted max-w-2xl">
        Estimate your daily energy consumption, get a recommended system size, and see product recommendations with pricing.
      </p>

      <SolarCalculator />
    </div>
  );
}