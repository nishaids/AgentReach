import { createServer } from "node:http";
import { readdirSync, statSync, createReadStream } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, extname } from "node:path";
const root = fileURLToPath(new URL("./dist", import.meta.url));
const files = new Map();
for (const path of readdirSync(root, { recursive: true })) {
  const file = join(root, path);
  if (statSync(file).isFile())
    files.set("/" + path.replaceAll("\\", "/"), file);
}
if (!files.has("/index.html") || !files.has("/sw.js"))
  throw Error("Build the offline application first.");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".json": "application/json",
};
const policy =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const server = createServer((req, res) => {
  res.setHeader("Content-Security-Policy", policy);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");
  if (!["HEAD", "GET"].includes(req.method))
    return res.writeHead(405, { Allow: "GET, HEAD" }).end();
  const path = req.url.split("?")[0];
  if (path === "/health")
    return res
      .writeHead(200, { "Content-Type": "application/json" })
      .end('{"status":"ok"}');
  const file =
    files.get(path) ??
    (path === "/" ||
    (/^\/[\w/-]+$/.test(path) &&
      req.headers.accept?.includes("text/html") &&
      !/^\/(v1|assets|ocr)(\/|$)/.test(path))
      ? files.get("/index.html")
      : undefined);
  if (!file) return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    types[extname(file)] ?? "application/octet-stream",
  );
  if (path.startsWith("/assets/"))
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  if (req.method === "HEAD") return res.end();
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
});
server.listen(Number(process.env.PORT ?? 4180), "127.0.0.1", () =>
  console.log(
    "AgentReach static server on http://127.0.0.1:" + server.address().port,
  ),
);
