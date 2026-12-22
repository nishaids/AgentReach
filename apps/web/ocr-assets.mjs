import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
mkdirSync("public/ocr", { recursive: true });
const copy = (src, dest) =>
  copyFileSync(require.resolve(src), "public/ocr/" + dest);
copy("tesseract.js/dist/worker.min.js", "worker.min.js");
copy("tesseract.js-core/tesseract-core-lstm.wasm.js", "core.js");
for (const code of ["eng", "tam", "hin"])
  copy(
    "@tesseract.js-data/" +
      code +
      "/4.0.0_best_int/" +
      code +
      ".traineddata.gz",
    code + ".traineddata.gz",
  );
