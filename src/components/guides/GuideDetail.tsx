"use client";

import { Tag, Calendar, ArrowLeft } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import type { BuyingGuide } from "@/types";

interface GuideDetailProps {
  guide: BuyingGuide;
}

export function GuideDetail({ guide }: GuideDetailProps) {
  return (
    <article className="mt-8 max-w-3xl">
      <header className="mb-8">
        <div className="flex items-center gap-2 text-[11px] text-muted mb-3">
          <span className="flex items-center gap-1">
            <Tag className="h-3 w-3" />
            {guide.category}
          </span>
          {guide.publishedAt && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {new Date(guide.publishedAt).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </span>
          )}
        </div>
        <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-ink sm:text-[40px]">{guide.title}</h1>
        <p className="mt-3 text-[16px] text-muted">{guide.excerpt}</p>
      </header>

      {guide.coverImage && (
        <div className="rounded-[12px] overflow-hidden mb-8 aspect-video sm:aspect-[16/9]">
          <Image
            src={guide.coverImage}
            alt={guide.title}
            width={1200}
            height={675}
            priority
            className="w-full h-full object-cover"
            sizes="(max-width: 768px) 100vw, 50vw"
          />
        </div>
      )}

      <div className="prose prose-ink max-w-none">
        <div dangerouslySetInnerHTML={{ __html: guide.content || "<p>Content coming soon.</p>" }} />
      </div>

      {guide.tags.length > 0 && (
        <div className="mt-8 flex flex-wrap gap-2">
          {guide.tags.map((tag) => (
            <span key={tag} className="px-3 py-1 rounded-full bg-tile text-[12px] font-medium text-ink">
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-10 pt-6 border-t border-line">
        <Link href="/guides" className="inline-flex items-center gap-2 text-brand hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Back to guides
        </Link>
      </div>
    </article>
  );
}