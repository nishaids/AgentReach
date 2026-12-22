import { test, expect } from "@playwright/test";

import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
const mimeType =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
test("user PPTX preserves source, notes, figures, edits and audience across offline reload", async ({
  page,
  context,
}, info) => {
  const buffer = await readFile("../../packages/fixtures/revenue.pptx");
  await page.goto("/workspace/new");
  await expect(
    page.getByText("Ready for offline use on this device."),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByText("Ready for offline use on this device."),
  ).toBeVisible();
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({ name: "Revenue.pptx", mimeType, buffer });
  await expect(page.locator(".quote")).toContainText("Revenue $98.36m");
  await page.getByText("Analyze audience").click();
  await expect(page.locator(".heat button")).toHaveCount(80);
  await page.getByLabel("Audience size").selectOption("70");
  await expect(page.locator(".heat button")).toHaveCount(70);
  await page.getByText("Apply verified changes").click();
  await expect(page.getByText("Export corrected PPTX")).toBeVisible();
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await expect(page.locator(".heat button")).toHaveCount(70);
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 12000 }),
    page.getByText("Export corrected PPTX").click(),
  ]);
  const file = info.outputPath("export.pptx");
  await download.saveAs(file);
  const original = unzipSync(buffer),
    changed = unzipSync(await readFile(file));
  expect(Object.keys(changed).sort()).toEqual(Object.keys(original).sort());
  for (const key of Object.keys(original)) {
    if (/^ppt\/slides\/slide\d+.xml$/.test(key)) {
      const doc = strFromU8(changed[key]);
      expect(doc).toContain("ellipse");
      expect(Number(doc.match(/<a:rPr[^>]*?sz="(\d+)"/)?.[1])).toBeGreaterThan(
        900,
      );
    } else expect(Buffer.compare(original[key], changed[key])).toBe(0);
  }
  await page.getByTitle("Undo").click();
  await expect(page.getByText("Export preserved PPTX")).toBeVisible();
  await page.getByTitle("Redo").click();
  await expect(page.getByText("Export corrected PPTX")).toBeVisible();
  await page.goto("/workspace/new");
  await page.locator("input[type=file]").first().setInputFiles(file);
  await expect(page.locator(".quote")).toContainText("Revenue $98.36m");
});
test("offline image OCR", async ({ page, context }) => {
  await page.goto("/workspace/new");
  await expect(
    page.getByText("Ready for offline use on this device."),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByText("Ready for offline use on this device."),
  ).toBeVisible();
  const image = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 320;
    const x = c.getContext("2d")!;
    x.fillStyle = "white";
    x.fillRect(0, 0, 900, 320);
    x.fillStyle = "black";
    x.font = "bold 72px Arial";
    x.fillText("REVENUE 2026", 80, 150);
    return c.toDataURL().split(",")[1];
  });
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(image, "base64"),
    });
  await page.getByText("Run local OCR").click();
  await expect(page.locator(".quote")).toContainText("2026");
});

test("static release headers, asset boundaries and readiness", async ({
  request,
}) => {
  const home = await request.get("/workspace/new", {
    headers: { Accept: "text/html" },
  });
  expect(home.status()).toBe(200);
  expect(home.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(home.headers()["referrer-policy"]).toBe("no-referrer");
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  expect(await (await request.get("/health")).json()).toEqual({ status: "ok" });
  for (const path of [
    "/.env",
    "/src/main.tsx",
    "/v1/export",
    "/assets/missing.js",
  ])
    expect((await request.get(path)).status()).toBe(404);
  expect((await request.post("/")).status()).toBe(405);
});
test("edit locks, custom audience and explicit project preferences", async ({
  page,
}, info) => {
  await page.goto("/workspace/new");
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles("../../packages/fixtures/revenue.pptx");
  await page.getByText("Analyze audience").click();
  await expect(page.locator(".heat button")).toHaveCount(80);
  await page.getByText("Slide elements and edit locks").click();
  await page.getByLabel("Lock", { exact: true }).first().check();
  await page.getByText("Apply verified changes").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Export corrected PPTX").click(),
  ]);
  const output = info.outputPath("locked.pptx");
  await download.saveAs(output);
  const changed = unzipSync(await readFile(output));
  const original = unzipSync(
    await readFile("../../packages/fixtures/revenue.pptx"),
  );
  expect(
    Buffer.compare(
      original["ppt/slides/slide1.xml"],
      changed["ppt/slides/slide1.xml"],
    ),
  ).toBe(0);
  const unlocked = strFromU8(changed["ppt/slides/slide2.xml"]);
  expect(Number(unlocked.match(/<a:rPr[^>]*?sz="(\d+)"/)?.[1])).toBeGreaterThan(
    900,
  );
  expect(unlocked).toMatch(/<a:endParaRPr[^>]*?sz="900"/);
  const keys = () =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((k) =>
        k.startsWith("agentreach.preferences."),
      ),
    );
  expect(await keys()).toHaveLength(0);
  await page
    .locator('input[accept=".json"]')
    .first()
    .setInputFiles({
      name: "seats.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify([
          { id: "Far", x: 1, z: 22, eye: 2 },
          { id: "Near", x: 0, z: 3, eye: 1.2, blocked: true },
        ]),
      ),
    });
  await expect(page.locator(".heat button")).toHaveCount(2);
  await page.getByText("Remember preferences", { exact: true }).click();
  await expect(page.getByText("Update saved preferences")).toBeVisible();
  expect(await keys()).toHaveLength(1);
  await page.getByText("Reset to full room").click();
  await expect(page.locator(".heat button")).toHaveCount(80);
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.locator(".heat button")).toHaveCount(2);
  await page.getByRole("button", { name: "Forget", exact: true }).click();
  expect(await keys()).toHaveLength(0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page
      .locator(".audienceDesk")
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({
      path: info.outputPath("audience-" + width + ".png"),
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
