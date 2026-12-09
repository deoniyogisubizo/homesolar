import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connectToDatabase } from "@/lib/mongodb";
import { Setting } from "@/models/Setting";
import {
  DEFAULT_SETTINGS,
  type SettingsMap,
  type SmtpSettings,
} from "@/lib/admin/settings-defaults";

type SettingKey = keyof SettingsMap;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Stored settings are merged onto the defaults so keys added in a later
 * release stay populated for documents that were saved before they existed.
 * Arrays (for example recipient lists) are replaced, never merged, and empty
 * strings are kept so a deliberately cleared field stays cleared.
 */
function mergeValue(fallback: unknown, incoming: unknown): unknown {
  if (incoming === undefined || incoming === null) return fallback;
  if (Array.isArray(incoming)) return incoming;
  if (isRecord(incoming) && isRecord(fallback)) {
    const merged: Record<string, unknown> = { ...incoming };
    for (const key of Object.keys(fallback)) {
      merged[key] = mergeValue(fallback[key], incoming[key]);
    }
    return merged;
  }
  return incoming;
}

function mergeSection(key: SettingKey, stored: unknown): unknown {
  const fallback = DEFAULT_SETTINGS[key];
  if (!isRecord(stored)) return fallback;
  return mergeValue(fallback, stored);
}

export async function getSettings(): Promise<SettingsMap> {
  "use cache";
  cacheLife("minutes");
  cacheTag("settings");

  await connectToDatabase();
  const documents = await Setting.find({
    key: { $in: Object.keys(DEFAULT_SETTINGS) },
  }).lean();

  const stored = new Map(documents.map((document) => [document.key, document.value]));
  const settings: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as SettingKey[]) {
    settings[key] = mergeSection(key, stored.get(key));
  }
  return settings as SettingsMap;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingsMap[K]> {
  const settings = await getSettings();
  return settings[key];
}

export function publicSmtpSettings(settings: SmtpSettings) {
  return {
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    username: settings.username,
    fromName: settings.fromName,
    fromEmail: settings.fromEmail,
    replyTo: settings.replyTo,
    hasPassword: Boolean(settings.passwordEncrypted),
  };
}

export function socialsForStorefront(socials: SettingsMap["contact"]["socials"]) {
  return socials.map((social) => ({
    platform: social.platform,
    label: social.label || social.platform,
    href: social.href || "#",
  }));
}
