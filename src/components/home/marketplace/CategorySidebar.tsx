import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ShowcaseIcon } from "@/components/home/marketplace/icons";
import type { ShowcaseCategoryItem } from "@/lib/marketplace-showcase";

/**
 * Category sidebar. Desktop: a vertical panel that scrolls when the list is
 * longer than the panel. Tablet and mobile: the same list becomes a
 * horizontally scrollable pill row above the cards.
 */
export function CategorySidebar({ items }: { items: ShowcaseCategoryItem[] }) {
  return (
    <nav
      aria-label="Shop categories"
      className="flex h-full flex-col rounded-[12px] bg-tile p-3 md:col-span-2 lg:col-span-1 lg:h-[380px]"
    >
      <ul className="marketplace-scroll flex gap-2 overflow-x-auto pb-1 lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-y-auto lg:overflow-x-hidden lg:pb-0">
        {items.map((item) => (
          <li key={item.id} className="shrink-0 lg:shrink">
            <Link
              href={item.href}
              className="group/row flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[15px] font-semibold text-ink transition-colors hover:bg-white lg:w-full"
            >
              {/* Small, dimmed icon so the category name carries the row. */}
              <ShowcaseIcon name={item.icon} className="h-3.5 w-3.5 shrink-0 text-ink/35" strokeWidth={2} />
              <span className="whitespace-nowrap lg:flex-1 lg:whitespace-normal">{item.label}</span>
              <ChevronRight
                className="h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-150 group-hover/row:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}