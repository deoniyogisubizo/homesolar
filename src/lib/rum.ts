/**
 * First-party real-user monitoring. No personal data, no IP storage: only the
 * metric, the route, a coarse device class and the connection type are sent.
 * Sampling is configurable through NEXT_PUBLIC_RUM_SAMPLE_RATE (0-1).
 */

"use client";

import { onCLS, onINP, onLCP, onFCP, onTTFB, type Metric } from "web-vitals";

const SAMPLE_RATE = Number(process.env.NEXT_PUBLIC_RUM_SAMPLE_RATE ?? "0.2");

function privacyRespected(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string };
  if (nav.globalPrivacyControl) return true;
  if (nav.doNotTrack === "1" || nav.doNotTrack === "yes") return true;
  return false;
}

function deviceClass(): string {
  if (typeof navigator === "undefined") return "unknown";
  const cores = navigator.hardwareConcurrency ?? 0;
  if (cores > 0 && cores <= 4) return "low";
  if (cores > 4 && cores <= 8) return "mid";
  return "high";
}

function connectionInfo(): { effectiveType: string; saveData: boolean } {
  const connection = (
    navigator as Navigator & {
      connection?: { effectiveType?: string; saveData?: boolean };
    }
  ).connection;
  return {
    effectiveType: connection?.effectiveType ?? "unknown",
    saveData: Boolean(connection?.saveData),
  };
}

function send(metric: Metric): void {
  if (privacyRespected()) return;
  if (Math.random() > SAMPLE_RATE) return;

  const { effectiveType, saveData } = connectionInfo();
  const payload = JSON.stringify({
    name: metric.name,
    value: Math.round(metric.value * 100) / 100,
    rating: metric.rating,
    route: window.location.pathname,
    navigationType: metric.navigationType,
    deviceClass: deviceClass(),
    effectiveType,
    saveData,
    metricId: metric.id,
  });

  const url = "/api/vitals";
  if (navigator.sendBeacon) {
    navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
  } else {
    void fetch(url, {
      method: "POST",
      body: payload,
      headers: { "content-type": "application/json" },
      keepalive: true,
    }).catch(() => undefined);
  }
}

/** Call once from a client island after load. */
export function initWebVitals(): void {
  onLCP(send);
  onINP(send);
  onCLS(send);
  onTTFB(send);
  onFCP(send);
}