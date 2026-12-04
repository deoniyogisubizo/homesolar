"use client";

import { useEffect } from "react";
import { initWebVitals } from "@/lib/rum";

/** Mounts first-party RUM collection after the page has loaded. */
export function WebVitals() {
  useEffect(() => {
    const start = () => window.setTimeout(initWebVitals, 0);
    if (document.readyState === "complete") {
      start();
    } else {
      window.addEventListener("load", start, { once: true });
      return () => window.removeEventListener("load", start);
    }
  }, []);

  return null;
}