import { CurrencyProvider } from "@/components/currency/CurrencyProvider";
import { getSetting } from "@/lib/admin/settings";
import { resolveStoreCurrency } from "@/lib/calculator";

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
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
