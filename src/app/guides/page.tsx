import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { GuidesList } from "@/components/guides/GuidesList";
import { getSetting } from "@/lib/admin/settings";

export const metadata: Metadata = {
  title: "Buying guides",
  robots: { index: true, follow: true },
};

export default async function GuidesPage() {
  const personalization = await getSetting("personalization");

  if (!personalization.guides.enabled) {
    notFound();
  }

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] text-muted">
        <Link href="/" className="hover:text-navy">Home</Link>
        <span>/</span>
        <span className="text-ink">Buying guides</span>
      </nav>

      <h1 className="mt-6 text-[26px] font-semibold tracking-[-0.03em] text-ink sm:text-[34px]">Buying guides</h1>
      <p className="mt-2 text-[13px] text-muted max-w-2xl">
        Expert advice to help you choose the right solar equipment for your home or business.
      </p>

      <GuidesList />
    </div>
  );
}