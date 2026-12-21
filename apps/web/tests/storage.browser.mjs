import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import fixture from "../../../packages/fixtures/android.json" with { type: "json" };
const server = await createServer({ server: { port: 0, host: "127.0.0.1" } });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + "mark.svg");
  const result = await page.evaluate(async (p) => {
    const store = await import("/src/store.ts");
    const { memory } = await import("/src/coordination.ts");
    const file = new File([new Uint8Array(1200000).fill(42)], "original.pdf", {
      type: "application/pdf",
    });
    const id = await store.create({ file, pages: [] }, false);
    const [project, doc] = await store.load(id);
    const dir = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle("agentreach-v1");
    const handle = await dir.getFileHandle(id);
    const fileOK =
      (await handle.getFile()).size === 1200000 &&
      new Uint8Array(await doc.file.arrayBuffer()).every((b) => b === 42);
    await store.update({ ...project, version: 2 });
    const conflict = await store.update({ ...project, version: 2 }).then(
      () => false,
      () => true,
    );
    await store.remove(id);
    const deleted = await dir.getFileHandle(id).then(
      () => false,
      (e) => e.name === "NotFoundError",
    );
    const rejected = await memory.remember(p, false).then(
      () => false,
      () => true,
    );
    await memory.remember(p, true);
    const restored = (await memory.list())[0].revisionId === p.revisionId;
    await memory.forget(p.revisionId);
    return {
      fileOK,
      conflict,
      deleted,
      rejected,
      restored,
      empty: !(await memory.list()).length,
    };
  }, fixture);
  assert.deepEqual(result, {
    fileOK: true,
    conflict: true,
    deleted: true,
    rejected: true,
    restored: true,
    empty: true,
  });
  console.log(result);
} finally {
  await browser.close();
  await server.close();
}
