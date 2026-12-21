import { test, expect } from "@playwright/test";
test("viewport and motion sweep", async ({ page }) => {
  test.setTimeout(240000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [768, 1024],
    [1280, 800],
    [360, 800],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page
      .locator(".hall img")
      .evaluate((image: HTMLImageElement) => image.decode());
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    });
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeAttached();
    for (const t of ["dark", "light"]) {
      if ((await page.locator("html").getAttribute("data-theme")) !== t)
        await page.getByRole("button", { name: "Switch theme" }).click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: "../../docs/screens/" + width + "-" + t + ".png",
      });
    }
  }
  expect(errors).toEqual([]);
});
