"use client";

import { usePathname } from "next/navigation";
import { SocialIcon } from "@/components/ui/SocialIcon";
import type { SocialLink } from "@/types";

type FloatingSocialIconsProps = {
  socials: SocialLink[];
};

/**
 * Desktop: a fixed vertical stack pinned to the right edge, vertically centered.
 * Mobile/tablet: rendered inline by <MobileSocialRow /> at the end of the page,
 * directly before the footer, so it scrolls with the content instead of
 * floating over it.
 */
export function FloatingSocialIcons({ socials }: FloatingSocialIconsProps) {
  const pathname = usePathname();

  if (!socials?.length) return null;

  const isAdmin = pathname?.startsWith("/admin") ?? false;
  if (isAdmin) return null;

  return (
    <div
      aria-label="Social media links"
      data-testid="social-stack"
      className="fixed right-4 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-2 lg:flex"
      role="navigation"
    >
      {socials.map((social) => (
        <a
          key={social.platform}
          href={social.href}
          aria-label={social.label}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-10 w-10 items-center justify-center bg-navy text-white transition-colors hover:bg-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-white"
        >
          <SocialIcon platform={social.platform} className="h-5 w-5" />
        </a>
      ))}
    </div>
  );
}

/**
 * Mobile/tablet social row. Rendered at the end of the page content, right
 * before the footer, so the links sit "at the ends" on small screens instead
 * of floating over the page like the desktop stack does.
 */
export function MobileSocialRow({ socials }: FloatingSocialIconsProps) {
  if (!socials?.length) return null;

  return (
    <div
      className="container-page py-5 lg:hidden"
      role="navigation"
      aria-label="Social media links"
      data-testid="social-row"
    >
      <div className="flex items-center justify-center gap-3 border-t border-line pt-5">
        {socials.map((social) => (
          <a
            key={social.platform}
            href={social.href}
            aria-label={social.label}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 w-10 items-center justify-center bg-navy text-white transition-colors hover:bg-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-white"
          >
            <SocialIcon platform={social.platform} className="h-5 w-5" />
          </a>
        ))}
      </div>
    </div>
  );
}