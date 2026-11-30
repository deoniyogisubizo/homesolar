import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { connectToDatabase } from "@/lib/mongodb";
import { BuyingGuide } from "@/models/BuyingGuide";
import { GuideDetail } from "@/components/guides/GuideDetail";
import { getSetting } from "@/lib/admin/settings";

export const instant = false;

type GuidePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: GuidePageProps): Promise<Metadata> {
  const { slug } = await params;
  await connectToDatabase();
  const guide = await BuyingGuide.findOne({ slug, status: "published" }).lean();

  if (!guide) {
    return { title: "Guide not found" };
  }

  return {
    title: guide.seoTitle || guide.title,
    description: guide.seoDescription || guide.excerpt,
    robots: guide.noindex ? { index: false, follow: false } : undefined,
  };
}

function serializeGuide(doc: { _id: { toString(): string }; title: string; slug: string; slugHistory: string[]; excerpt: string; content: string; coverImage: string; category: string; tags: string[]; featuredOrder?: number | null; seoTitle: string; seoDescription: string; noindex: boolean; status: string; publishedAt?: Date | null; createdAt?: Date; updatedAt?: Date }) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    slug: doc.slug,
    slugHistory: doc.slugHistory ?? [],
    excerpt: doc.excerpt,
    content: doc.content,
    coverImage: doc.coverImage,
    category: doc.category,
    tags: doc.tags ?? [],
    featuredOrder: doc.featuredOrder ?? null,
    seoTitle: doc.seoTitle,
    seoDescription: doc.seoDescription,
    noindex: doc.noindex,
    status: doc.status as "draft" | "published" | "archived",
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
    createdAt: doc.createdAt?.toISOString() ?? new Date().toISOString(),
    updatedAt: doc.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}

export default async function GuidePage({ params }: GuidePageProps) {
  const { slug } = await params;
  const personalization = await getSetting("personalization");

  if (!personalization.guides.enabled) {
    notFound();
  }

  await connectToDatabase();
  const guide = await BuyingGuide.findOne({ slug, status: "published" }).lean();

  if (!guide) {
    notFound();
  }

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] text-muted">
        <Link href="/" className="hover:text-navy">Home</Link>
        <span>/</span>
        <Link href="/guides" className="hover:text-navy">Guides</Link>
        <span>/</span>
        <span className="text-ink">{guide.title}</span>
      </nav>

      <GuideDetail guide={serializeGuide(guide as never)} />
    </div>
  );
}