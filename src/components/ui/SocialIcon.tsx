import type { SocialLink } from "@/types";

type SocialIconProps = {
  platform: SocialLink["platform"];
  className?: string;
};

export function SocialIcon({ platform, className = "h-4 w-4" }: SocialIconProps) {
  if (platform === "facebook") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M14.5 8.5V6.8c0-.8.5-1 1.1-1h2.1V2.1C17.3 2 16.3 2 15.2 2c-2.6 0-4.3 1.6-4.3 4.4v2.1H7.4v3.3h3.5V22h3.6v-10.2h3l.5-3.3h-3.5z" />
      </svg>
    );
  }

  if (platform === "instagram") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (platform === "twitter") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M18.2 3h3.4l-7.5 8.6L23 21h-6.9l-4.9-6.4L5.5 21H2.1l8-9.2L1.5 3h7.1l4.4 5.8L18.2 3zm-1.2 16.1h1.9L7.2 5H5.2l11.8 14.1z" />
      </svg>
    );
  }

  if (platform === "linkedin") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M6.5 8.3H2.8V21h3.7V8.3zM4.7 2.6a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM21.2 13.8c0-3.8-2-5.6-4.7-5.6-2.2 0-3.2 1.2-3.7 2V8.3H9.1V21h3.7v-7.1c0-1.9.4-3.7 2.7-3.7 2.2 0 2.2 2.1 2.2 3.8v7h3.5v-7.2z" />
      </svg>
    );
  }

  if (platform === "whatsapp") {
    return (
      <svg viewBox="0 0 448 512" fill="currentColor" className={className} aria-hidden="true">
        <path d="M380.9 97.1C339 52.7 282.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94.2-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-34.5-17-39.8-18.9-5.3-1.9-9.2-2.9-12.9 2.9-3.7 5.8-14.3 18-17.5 21.8-3.2 3.7-6.5 4.2-12 1.3-32.6-16.3-54-29.2-75.5-66-2.8-5.5 0-9.2 3.4-12.4 3.5-3.5 7.8-8.9 11.7-13.4 3.9-4.5 5.2-7.7 7.8-12.8 2.6-5.1 1.3-9.7-1-13.6-2.3-3.9-12.4-30-17-41.1-4.5-10.8-9-9.3-12.4-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.5-19.6 19.1-19.6 46.6 0 27.5 20 53.7 22.8 57.4 2.8 3.7 39.3 60 95.3 84.1 33.3 14.4 47.1 15.1 64.4 12.8 12.5-1.7 32.5-12.9 37.1-25.4 4.6-12.5 4.6-23.2 3.2-25.4-1.3-2.3-5.1-3.7-10.6-6.5z" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.8 4.8 12 4.8 12 4.8s-5.8 0-7.6.4a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.8.4 7.6.4 7.6.4s5.8 0 7.6-.4a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8zM10 15.2V8.8l5.4 3.2-5.4 3.2z" />
    </svg>
  );
}
