import type { ReactNode } from "react";

/**
 * White bordered card that carries a section's title. It stays inside the page
 * container so the heading has breathing room from the edges of the page.
 */
export function SectionTitleBand({ children }: { children: ReactNode }) {
  return (
    <div className="container-page">
      <div className="border border-line bg-white px-6 py-6 lg:py-8">
        <h2 className="text-center text-[30px]! font-semibold! tracking-[-0.02em]! text-ink lg:text-[32px]!">
          {children}
        </h2>
      </div>
    </div>
  );
}
