import { ShowcaseIcon } from "@/components/home/marketplace/icons";
import type { ShowcaseQuickAction } from "@/lib/marketplace-showcase";

/**
 * Small floating action cluster: a chat button (wired to WhatsApp when the
 * store has a number) and a visual-search button that jumps to /search.
 * Anchored to the promo card's right edge, vertically centred.
 */
export function QuickActions({ actions }: { actions: ShowcaseQuickAction[] }) {
  if (!actions.length) return null;

  return (
    <div className="absolute right-3 top-1/2 hidden -translate-y-1/2 flex-col items-center gap-1 rounded-[10px] bg-white p-1 shadow-[0_10px_24px_rgba(11,31,58,0.18)] lg:flex">
      {actions.map((action, position) => (
        <div key={action.id} className="contents">
          {position > 0 ? <span className="mx-auto h-px w-5 bg-line" /> : null}
          <a
            href={action.href}
            aria-label={action.label}
            title={action.label}
            className="flex h-9 w-9 items-center justify-center rounded-[8px] text-ink transition-colors hover:bg-tile hover:text-brand"
          >
            <ShowcaseIcon name={action.icon} className="h-[18px] w-[18px]" />
          </a>
        </div>
      ))}
    </div>
  );
}