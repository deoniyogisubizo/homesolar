import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { guardPage } from "@/lib/admin/page-guard";
import { connectToDatabase } from "@/lib/mongodb";
import { WebVital } from "@/models/WebVital";

export const metadata = { title: "Performance" };

/** Budget targets from the production speed pass (section 0). */
const BUDGETS: Record<string, { p75: number; unit: string; label: string }> = {
  LCP: { p75: 2500, unit: "ms", label: "Largest Contentful Paint" },
  INP: { p75: 100, unit: "ms", label: "Interaction to Next Paint" },
  CLS: { p75: 0.1, unit: "", label: "Cumulative Layout Shift" },
  TTFB: { p75: 800, unit: "ms", label: "Time to First Byte" },
  FCP: { p75: 1800, unit: "ms", label: "First Contentful Paint" },
};

const METRIC_ORDER = ["LCP", "INP", "CLS", "TTFB", "FCP"] as const;

type Row = {
  route: string;
  name: string;
  samples: number;
  p50: number;
  p75: number;
  worst: number;
  slowNetwork: number;
};

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index];
}

export default async function PerformancePage() {
  await guardPage("dashboard:read");
  await connectToDatabase();

  // Recent window only: the newest 1000 samples keep the aggregation cheap.
  const samples = await WebVital.find({}).sort({ createdAt: -1 }).limit(1000).lean();

  const groups = new Map<string, typeof samples>();
  for (const sample of samples) {
    const key = `${sample.route}|${sample.name}`;
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }

  const rows: Row[] = [];
  for (const [key, group] of groups) {
    const [route, name] = key.split("|");
    const values = group.map((sample) => sample.value);
    rows.push({
      route,
      name,
      samples: values.length,
      p50: percentile(values, 50),
      p75: percentile(values, 75),
      worst: Math.max(...values),
      slowNetwork: group.filter(
        (sample) => sample.effectiveType === "2g" || sample.effectiveType === "slow-3g" || sample.saveData,
      ).length,
    });
  }

  rows.sort((a, b) => a.route.localeCompare(b.route) || METRIC_ORDER.indexOf(a.name as never) - METRIC_ORDER.indexOf(b.name as never));

  const overall = METRIC_ORDER.map((name) => {
    const values = samples.filter((sample) => sample.name === name).map((sample) => sample.value);
    return {
      name,
      budget: BUDGETS[name],
      p50: percentile(values, 50),
      p75: percentile(values, 75),
      samples: values.length,
      pass: values.length === 0 || percentile(values, 75) <= BUDGETS[name].p75,
    };
  });

  const oldest = samples.at(-1)?.createdAt;
  const newest = samples[0]?.createdAt;

  const number = (value: number, unit: string) =>
    unit === "ms" ? `${Math.round(value)} ms` : value.toFixed(3);

  return (
    <>
      <PageHeader
        title="Performance"
        description="Real-user Core Web Vitals collected in the browser, against the budget targets."
        breadcrumbs={[{ label: "Settings" }, { label: "Performance" }]}
      />
      <PageBody>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-[8px] border border-admin-line bg-white p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-admin-muted">Samples</p>
            <p className="mt-2 text-[22px] font-semibold text-ink">{samples.length}</p>
            <p className="mt-1 text-[11px] text-admin-muted">
              {newest && oldest
                ? `${newest.toLocaleDateString("en-GB")} → ${oldest.toLocaleDateString("en-GB")} (newest 1000)`
                : "No data yet"}
            </p>
          </div>
          {overall.map((metric) => (
            <div key={metric.name} className="rounded-[8px] border border-admin-line bg-white p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-admin-muted">
                {metric.name} p75 — {metric.budget.label}
              </p>
              <p className="mt-2 text-[22px] font-semibold text-ink">
                {metric.samples ? number(metric.p75, metric.budget.unit) : "—"}
              </p>
              <p className={`mt-1 text-[11px] ${metric.pass ? "text-success" : "text-danger"}`}>
                {metric.samples
                  ? `${metric.pass ? "within" : "over"} budget (target ${number(metric.budget.p75, metric.budget.unit)})`
                  : "waiting for samples"}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 overflow-x-auto rounded-[8px] border border-admin-line bg-white">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-admin-line text-[10px] uppercase tracking-[0.12em] text-admin-muted">
              <tr>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Metric</th>
                <th className="px-4 py-3 text-right">Samples</th>
                <th className="px-4 py-3 text-right">p50</th>
                <th className="px-4 py-3 text-right">p75</th>
                <th className="px-4 py-3 text-right">Worst</th>
                <th className="px-4 py-3 text-right">Slow network</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const budget = BUDGETS[row.name];
                const pass = !budget || row.p75 <= budget.p75;
                return (
                  <tr key={`${row.route}|${row.name}`} className="border-b border-admin-line last:border-0">
                    <td className="px-4 py-2.5 font-medium text-ink">{row.route}</td>
                    <td className="px-4 py-2.5 text-admin-muted">{row.name}</td>
                    <td className="px-4 py-2.5 text-right text-ink">{row.samples}</td>
                    <td className="px-4 py-2.5 text-right text-ink">{number(row.p50, budget?.unit ?? "ms")}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${pass ? "text-success" : "text-danger"}`}>
                      {number(row.p75, budget?.unit ?? "ms")}
                    </td>
                    <td className="px-4 py-2.5 text-right text-admin-muted">{number(row.worst, budget?.unit ?? "ms")}</td>
                    <td className="px-4 py-2.5 text-right text-admin-muted">{row.slowNetwork}</td>
                  </tr>
                );
              })}
              {!rows.length ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[13px] text-admin-muted">
                    No real-user samples yet. They arrive from the storefront after deployment.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-[12px] leading-6 text-admin-muted">
          Service worker status is controlled by the <code className="text-ink">performance</code> setting document
          (serviceWorkerEnabled=false disables caching and makes the worker unregister itself). Samples are
          anonymised: route, metric value, device class and connection type only. Personal data and IPs are never stored.
        </p>
      </PageBody>
    </>
  );
}