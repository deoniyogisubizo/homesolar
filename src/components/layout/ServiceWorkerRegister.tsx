"use client";

import { useEffect } from "react";

/**
 * Registers the storefront service worker in production only, after load, so
 * the first paint is never blocked. The worker itself decides what to cache and
 * honours the remote kill switch.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // A failed registration must never break the storefront.
      });
    };

    if (document.readyState === "complete") {
      window.setTimeout(register, 0);
    } else {
      window.addEventListener("load", () => window.setTimeout(register, 0), { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);

  return null;
}