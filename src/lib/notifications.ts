export type NotificationChannel = "whatsapp" | "sms" | "email";

export type NotificationPayload = {
  to: string;
  channel: NotificationChannel;
  template: string;
  variables: Record<string, string>;
};

/**
 * Cart recovery currently has no delivery provider. Returning false keeps the
 * abandonment stage unchanged instead of reporting a message that was never
 * sent. Transactional order messages use the invoice outbox instead.
 */
export async function sendNotification(payload: NotificationPayload): Promise<boolean> {
  void payload;
  return false;
}

export function buildAbandonmentMessage(
  stage: "reminder" | "social_proof" | "incentive",
  variables: {
    cartUrl: string;
    itemNames: string[];
    cartValue: number;
    /** Symbol of the currency the cart value is denominated in. */
    currencySymbol?: string;
    incentiveCode?: string;
    incentivePercent?: number;
    incentiveExpiresHours?: number;
  },
): { template: string; variables: Record<string, string> } {
  const symbol = variables.currencySymbol?.trim() || "FRw";
  const cartValue = `${variables.cartValue.toLocaleString("en-RW")} ${symbol}`;
  const baseVars = {
    cart_url: variables.cartUrl,
    item_list: variables.itemNames.join(", "),
    cart_value: cartValue,
  };

  switch (stage) {
    case "reminder":
      return {
        template: "cart_abandonment_reminder",
        variables: {
          ...baseVars,
          message: `You left ${variables.itemNames.length} item(s) in your cart worth ${cartValue}. Complete your order: ${variables.cartUrl}`,
        },
      };
    case "social_proof":
      return {
        template: "cart_abandonment_social_proof",
        variables: {
          ...baseVars,
          message: `Others are buying ${variables.itemNames[0]}! Don't miss out. Complete your order: ${variables.cartUrl}`,
        },
      };
    case "incentive":
      return {
        template: "cart_abandonment_incentive",
        variables: {
          ...baseVars,
          incentive_code: variables.incentiveCode ?? "",
          incentive_percent: String(variables.incentivePercent ?? 0),
          incentive_expires: `${variables.incentiveExpiresHours ?? 48}h`,
          message: `Get ${variables.incentivePercent ?? 5}% off with code ${variables.incentiveCode ?? "SAVE5"}! Expires in ${variables.incentiveExpiresHours ?? 48}h. Complete your order: ${variables.cartUrl}`,
        },
      };
  }
}