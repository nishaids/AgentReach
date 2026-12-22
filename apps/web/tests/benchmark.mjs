import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { cpus, totalmem } from "node:os";
const child = spawn(process.execPath, ["serve.mjs"], {
  env: { ...process.env, PORT: "4187" },
  stdio: ["ignore", "pipe", "inherit"],
  windowsHide: true,
});
let browser;
try {
  await once(child.stdout, "data");
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ["--enable-precise-memory-info"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const values = {},
    record = (key, value) => (values[key] ??= []).push(Number(value));
  const buffer = await readFile("../../packages/fixtures/revenue.pptx");
  console.log(
    cpus()[0].model,
    Math.round(totalmem() / 1024 ** 3) + " GiB",
    browser.version(),
    buffer.length + " bytes",
  );
  const url = "http://127.0.0.1:4187/workspace/new";
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  for (let i = 0; i < 25; i++) {
    await page.goto(url);
    const input = page.locator("input[type=file]").first();
    await input.waitFor({ state: "attached" });
    let start = performance.now();
    await input.setInputFiles({
      name: "fixture-" + i + ".pptx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      buffer,
    });
    await page.locator(".quote").first().waitFor();
    record("importToQuoteMs", performance.now() - start);
    await page.evaluate(() => {
      let t = performance.now();
      window.gap = 0;
      setInterval(() => {
        let n = performance.now();
        window.gap = Math.max(window.gap, n - t);
        t = n;
      }, 10);
    });
    await page.getByText("Analyze audience").click();
    const activity = page.getByTestId("analysis-activity");
    await activity.waitFor();
    const d = await activity.evaluate((e) => ({ ...e.dataset }));
    record("workerPlusTransferMs", d.elapsed);
    record("coverageMs", d.geometry);
    record("redesignAndRankingMs", d.worker - d.geometry);
    await page.getByLabel("Audience size").selectOption("70");
    await page.locator(".heat button").nth(69).waitFor();
    await page.locator(".heat button").nth(79).waitFor({ state: "detached" });
    await page.getByText("Reset to full room").click();
    await page.locator('[data-cached="true"]').waitFor();
    record("cacheLookupMs", await activity.getAttribute("data-elapsed"));
    record("maxIntervalMs", await page.evaluate(() => window.gap));
    record(
      "jsHeapMiB",
      await page.evaluate(() => performance.memory.usedJSHeapSize / 1024 ** 2),
    );
  }
  for (const [k, v] of Object.entries(values)) {
    v.sort((a, b) => a - b);
    console.log(
      k,
      [0.5, 0.95, 0.99]
        .map((q) => v[Math.ceil(q * v.length) - 1].toFixed(3))
        .join(" / "),
    );
  }
} finally {
  await browser?.close();
  child.kill();
}
