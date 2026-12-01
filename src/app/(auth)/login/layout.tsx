import { CurrencyProvider } from "@/components/currency/CurrencyProvider";
import { getSetting } from "@/lib/admin/settings";
import { resolveStoreCurrency } from "@/lib/calculator";

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  const general = await getSetting("general");
  return (
    <CurrencyProvider
      storeCurrency={resolveStoreCurrency(general.currency)}
      currencyFormat={general.currencyFormat}
      currencySymbol={general.currencySymbol}
    >
      {children}
    </CurrencyProvider>
  );
}
