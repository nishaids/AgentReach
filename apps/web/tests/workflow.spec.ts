import { test, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import AxeBuilder from "@axe-core/playwright";
test("geometry and fallback", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(
      HTMLCanvasElement.prototype.getContext,
      {
        apply: (f, t, a) => (a[0] === "webgl2" ? null : Reflect.apply(f, t, a)),
      },
    );
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "back row",
  );
  const read = page.getByTestId("distance").first();
  const before = await read.innerText();
  await page
    .getByRole("button", { name: /Seat A01/ })
    .first()
    .click();
  await expect(read).not.toHaveText(before);
  await page.getByRole("button", { name: "Explore in 3D" }).click();
  await expect(page.getByText("2D fallback")).toBeVisible();
  await page.goto("/lab");
  await page.getByRole("button", { name: "View as Data Table" }).click();
  await page.getByRole("button", { name: "A01", exact: true }).click();
  await expect(page.getByLabel("Audience seat")).toHaveValue("A01");

  await page.getByRole("spinbutton", { name: "Room depth" }).fill("16");
  await page.getByRole("spinbutton", { name: "Room depth" }).press("Tab");
  await expect(
    page.getByRole("spinbutton", { name: "Room depth" }),
  ).toHaveValue("16");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Export profile").click(),
  ]);
  await page.goto("/transfer");
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles(
      await file.path().then(async (path) => ({
        name: "profile.json",
        mimeType: "application/json",
        buffer: await (await import("node:fs/promises")).readFile(path),
      })),
    );
  await expect(page.getByText("Lecture hall").first()).toBeVisible();
});
test("PDF to local project and offline report", async ({ page, context }) => {
  await page.goto("/workspace/new");
  const input = page.locator("input[type=file]").first();
  await input.setInputFiles({
    name: "bad.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("junk"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  const doc = await PDFDocument.create();
  doc.addPage([800, 450]).drawText("Small label", {
    size: 6,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  doc.addPage([800, 450]).drawText("Larger heading", { size: 50 });
  await input.setInputFiles({
    name: "real.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await expect(
    page.locator(".quote,td").filter({ hasText: "Small label" }).first(),
  ).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.locator(".quote").getByText("Larger heading", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("link", { name: "Report", exact: true }).first().click();
  await expect(page.getByText(/Print/).first()).toBeVisible();
  await expect(
    page.locator(".quote,td").filter({ hasText: "Small label" }).first(),
  ).toBeVisible();
});
test("pattern", async ({ page }) => {
  await page.goto("/calibrate");
  await expect(page.locator("[data-marker]")).toHaveCount(4);
  await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Manifest").click(),
  ]);
});
test("sample, comparison and keyboard", async ({ page }) => {
  await page.goto("/workspace");
  await page.getByText("Try sample project").click();
  await expect(
    page.getByRole("button", { name: "Slide 10", exact: true }),
  ).toBeAttached();
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Reveal" })).toBeVisible();
  await page
    .getByRole("link", { name: "Optimize", exact: true })
    .first()
    .click();
  await expect(page.getByText(/EXACT|NO_FEASIBLE/).first()).toBeVisible();
  await page.locator(".options button").last().click();
  const before = await page.locator(".bottom span").nth(1).innerText();
  await page.getByRole("button", { name: "Apply to model" }).click();
  await expect(page.locator(".bottom span").nth(1)).not.toHaveText(before);
  await page.getByTitle("Undo").click();
  await expect(page.locator(".bottom span").nth(1)).toHaveText(before);
});
test("audit", async ({ page }) => {
  for (const url of ["/", "/lab", "/workspace"]) {
    await page.goto(url);
    await page.locator("h1").first().waitFor();
    if (url === "/workspace") {
      await page.getByText("Try sample project").click();
      await page.waitForURL(/workspace\/.+/);
    }
    for (const route of url === "/workspace" ? ["slides", "report"] : [""]) {
      if (route === "report")
        await page
          .getByRole("link", { name: "Report", exact: true })
          .first()
          .click();
      await page.evaluate(() => document.fonts.ready);
      const issues = (await new AxeBuilder({ page }).analyze()).violations
        .filter((v) => ["serious", "critical"].includes(v.impact || ""))
        .map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)]);
      expect.soft(issues, url + route).toEqual([]);
    }
  }
});

test("local research and privacy navigation on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/research");
  const fixture = {
    schemaVersion: 1,
    source: "Synthetic test",
    task: "test",
    n: 2,
    models: {
      sample: {
        accuracy: 0.5,
        brier: 0.25,
        ece: 0,
        calibration: [{ predicted: 0.5, observed: 0.5, n: 2 }],
      },
    },
  };
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "evaluation.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(fixture)),
    });
  await expect(page.getByRole("cell", { name: "0.250" })).toBeVisible();
  await page.getByText("Venue Memory Lineage").click();
  await expect(page.getByText("Saved venue profiles")).toBeVisible();
  await page.getByText("Privacy & Local Storage").click();
  await expect(page.getByText("Export configurations")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
});
