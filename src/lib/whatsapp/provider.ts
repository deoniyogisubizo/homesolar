import "server-only";

import { normalizePhone } from "@/lib/whatsapp-core";
import { getWhatsAppConfig } from "@/lib/whatsapp/config";

export type TemplateDocument = {
  id?: string;
  link?: string;
  filename: string;
};

export type TemplateSendInput = {
  to: string;
  templateName: string;
  languageCode: string;
  variables: string[];
  document?: TemplateDocument;
};

export type TemplateSendResult =
  | { ok: true; messageId: string }
  | { ok: false; error: string; retryable: boolean };

export type MediaUploadInput = {
  filename: string;
  mimeType: string;
  data: Buffer;
};

export type MediaUploadResult =
  | { ok: true; mediaId: string }
  | { ok: false; error: string; retryable: boolean };

export type WhatsAppProvider = {
  name: "cloud_api" | "null";
  configured: boolean;
  sendTemplate(input: TemplateSendInput): Promise<TemplateSendResult>;
  uploadMedia(input: MediaUploadInput): Promise<MediaUploadResult>;
};

class CloudApiProvider implements WhatsAppProvider {
  name = "cloud_api" as const;

  constructor(
    private readonly graphVersion: string,
    private readonly phoneNumberId: string,
    private readonly accessToken: string,
  ) {}

  get configured() {
    return Boolean(this.phoneNumberId && this.accessToken);
  }

  async sendTemplate(input: TemplateSendInput): Promise<TemplateSendResult> {
    const to = normalizePhone(input.to);
    if (!to) {
      return { ok: false, error: "The recipient number is not valid.", retryable: false };
    }

    const parameters = input.variables.map((value) => ({
      type: "text",
      text: value || " ",
    }));

    const components: Array<Record<string, unknown>> = [];
    if (input.document) {
      const document = input.document.id
        ? { id: input.document.id, filename: input.document.filename }
        : { link: input.document.link, filename: input.document.filename };
      components.push({
        type: "header",
        parameters: [{ type: "document", document }],
      });
    }
    if (parameters.length) {
      components.push({ type: "body", parameters });
    }

    const body = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: to.slice(1),
      type: "template",
      template: {
        name: input.templateName,
        language: { code: input.languageCode || "en" },
        ...(components.length ? { components } : {}),
      },
    };

    try {
      const response = await fetch(
        `https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20_000),
          cache: "no-store",
        },
      );

      const payload = (await response.json().catch(() => null)) as
        | {
            messages?: Array<{ id?: string }>;
            error?: { message?: string; code?: number; type?: string };
          }
        | null;

      if (!response.ok) {
        const message = payload?.error?.message ?? `WhatsApp API returned ${response.status}.`;
        const retryable = response.status === 429 || response.status >= 500;
        return { ok: false, error: message, retryable };
      }

      const messageId = payload?.messages?.[0]?.id;
      if (!messageId) {
        return { ok: false, error: "WhatsApp API did not return a message id.", retryable: true };
      }
      return { ok: true, messageId };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to reach the WhatsApp API.";
      return { ok: false, error: message, retryable: true };
    }
  }

  async uploadMedia(input: MediaUploadInput): Promise<MediaUploadResult> {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", input.mimeType);
    form.append(
      "file",
      new Blob([new Uint8Array(input.data)], { type: input.mimeType }),
      input.filename,
    );

    try {
      const response = await fetch(
        `https://graph.facebook.com/${this.graphVersion}/${this.phoneNumberId}/media`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${this.accessToken}` },
          body: form,
          signal: AbortSignal.timeout(30_000),
          cache: "no-store",
        },
      );

      const payload = (await response.json().catch(() => null)) as
        | { id?: string; error?: { message?: string } }
        | null;

      if (!response.ok || !payload?.id) {
        const message = payload?.error?.message ?? `WhatsApp media upload returned ${response.status}.`;
        const retryable = response.status === 429 || response.status >= 500;
        return { ok: false, error: message, retryable };
      }
      return { ok: true, mediaId: payload.id };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to upload the invoice PDF.";
      return { ok: false, error: message, retryable: true };
    }
  }
}

class NullProvider implements WhatsAppProvider {
  name = "null" as const;
  configured = false;

  async sendTemplate(): Promise<TemplateSendResult> {
    return {
      ok: false,
      error: "WhatsApp Cloud API is not configured. Set WHATSAPP_* environment variables and enable it in invoice settings.",
      retryable: false,
    };
  }

  async uploadMedia(): Promise<MediaUploadResult> {
    return {
      ok: false,
      error: "WhatsApp Cloud API is not configured, so the invoice PDF cannot be uploaded.",
      retryable: false,
    };
  }
}

export function getWhatsAppProvider(): WhatsAppProvider {
  const config = getWhatsAppConfig();
  if (!config.enabled || !config.phoneNumberId || !config.accessToken) {
    return new NullProvider();
  }
  return new CloudApiProvider(config.graphVersion, config.phoneNumberId, config.accessToken);
}
