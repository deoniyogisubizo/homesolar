"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ChevronRight, BookOpen, Tag, Calendar } from "lucide-react";
import type { BuyingGuide } from "@/types";


export function GuidesList() {
  const [guides, setGuides] = useState<BuyingGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchGuides() {
      try {
        const response = await fetch("/api/guides");
        const data = await response.json();
        if (data.ok) {
          setGuides(data.guides);
        } else {
          setError(data.error ?? "Failed to load guides");
        }
      } catch {
        setError("Network error");
      } finally {
        setLoading(false);
      }
    }
    fetchGuides();
  }, []);

  if (loading) {
    return (
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-[8px] border border-line bg-white p-6 animate-pulse">
            <div className="h-40 w-full rounded-[6px] bg-tile" />
            <div className="mt-4 h-6 w-3/4 bg-tile rounded" />
            <div className="mt-2 h-4 w-1/2 bg-tile rounded" />
            <div className="mt-4 h-4 w-1/3 bg-tile rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return <p className="mt-8 text-center text-danger">{error}</p>;
  }

  if (guides.length === 0) {
    return (
      <div className="mt-8 text-center py-12">
        <BookOpen className="h-12 w-12 mx-auto text-muted" />
        <h3 className="mt-4 text-[16px] font-semibold text-ink">No guides available</h3>
        <p className="mt-2 text-muted">Check back soon for expert buying guides.</p>
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {guides.map((guide) => (
        <Link key={guide.slug} href={`/guides/${guide.slug}`} className="group rounded-[8px] border border-line bg-white p-6 hover:border-brand hover:shadow-lg transition-all">
          {guide.coverImage && (
            <div className="relative aspect-video rounded-[6px] overflow-hidden mb-4">
              <img
                src={guide.coverImage}
                alt=""
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
          )}
          <div className="flex items-center gap-2 text-[11px] text-muted mb-2">
            <span className="flex items-center gap-1">
              <Tag className="h-3 w-3" />
              {guide.category}
            </span>
            {guide.publishedAt && (
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {new Date(guide.publishedAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
              </span>
            )}
          </div>
          <h3 className="text-[16px] font-semibold text-ink group-hover:text-brand transition-colors line-clamp-2">
            {guide.title}
          </h3>
          <p className="mt-2 text-[13px] text-muted line-clamp-3">{guide.excerpt}</p>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-[12px] font-medium text-brand group-hover:underline">Read guide</span>
            <ChevronRight className="h-4 w-4 text-muted group-hover:text-brand transition-colors" />
          </div>
        </Link>
      ))}
    </div>
  );
}