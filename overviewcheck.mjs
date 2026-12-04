import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
await page.goto("http://localhost:3000/admin/login", { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForSelector('#email', { timeout: 120000 });
await page.fill('#email', "shop@solarhome.com");
await page.fill('#password', "shop125!");
await page.click('button[type="submit"]');
await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 120000 });
await page.waitForTimeout(4500);

const apiPayload = await page.evaluate(async () => {
  const res = await fetch("/api/admin/overview?period=today");
  const json = await res.json();
  return {
    inStockTotal: json.inStockTotal,
    superCategoryCounts: json.superCategoryCounts,
    lowStockCount: json.lowStockCount,
    lowStockProducts: (json.lowStockProducts ?? []).slice(0, 4),
    pendingOrders: json.pendingOrders,
    deliveredOrders: json.deliveredOrders,
  };
});
console.log(JSON.stringify(apiPayload, null, 1));

const text = await page.evaluate(() => document.querySelector("main").innerText.replace(/\n+/g, " | "));
console.log("\nPAGE:", text.slice(0, 1000));
await page.locator("main").screenshot({ path: "/tmp/dashboard-new.png" });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(1500);
await page.locator("main").screenshot({ path: "/tmp/dashboard-new-mobile.png" });
await browser.close();
