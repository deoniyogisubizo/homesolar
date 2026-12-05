import Image from "next/image";
import Link from "next/link";
import type { ShowcaseFrequentItem } from "@/lib/marketplace-showcase";

/**
 * One "Frequently searched" card: heading, the search term, and a white image
 * box. The whole card links to the search results for that term.
 */
export function FrequentCard({ item }: { item: ShowcaseFrequentItem }) {
  return (
    <Link
      href={item.href}
      className="group/card flex h-full flex-col rounded-[12px] bg-tile p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(11,31,58,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:h-[380px] lg:p-5"
    >
      <p className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink">Frequently searched</p>
      <p className="mt-1 text-[12px] text-muted">{item.label}</p>

      <div className="mt-3 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[10px] bg-white">
        <div className="relative h-full w-full">
          <Image
            src={item.image}
            alt={item.alt}
            fill
            sizes="(min-width: 1280px) 220px, (min-width: 768px) 30vw, 240px"
            className="object-contain p-4 transition-transform duration-300 group-hover/card:scale-[1.03]"
          />
        </div>
      </div>
    </Link>
  );
}