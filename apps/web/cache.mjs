import { readdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = [
  "/index.html",
  "/mark.svg",
  ...readdirSync("dist/ocr").map((n) => "/ocr/" + n),
  ...readdirSync("dist/assets").map((n) => "/assets/" + n),
];
files.sort();
const hash = createHash("sha256");
for (const file of files) hash.update(file).update(readFileSync("dist" + file));
writeFileSync(
  "dist/sw.js",
  `
const KEY='reach-${hash.digest("hex").slice(0, 24)}'
const files=${JSON.stringify(files)}
self.oninstall=e=>e.waitUntil(caches.open(KEY).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('reach-')&&k!==KEY).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 const u=new URL(e.request.url)
 if(u.origin!==location.origin||e.request.method!=='GET')return
 const key=e.request.mode==='navigate'?'/index.html':u.pathname
 if(files.includes(key))e.respondWith(caches.open(KEY).then(c=>c.match(key)).then(r=>r||fetch(e.request)))
}`,
);
