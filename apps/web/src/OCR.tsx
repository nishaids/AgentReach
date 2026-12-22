import { useState, useEffect, useRef } from "react";
import type { Page } from "./ingest";
import type { Worker as OCRWorker } from "tesseract.js";
export function OCR({
  page,
  save,
}: {
  page: Page;
  save: (blocks: Page["blocks"]) => void;
}) {
  const [language, choose] = useState("eng"),
    [message, status] = useState(""),
    [busy, set] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), [page.image]);
  async function read() {
    const controller = new AbortController();
    current.current = controller;
    set(true);
    status("Reading text locally…");
    let worker: OCRWorker | undefined;
    const timer = setTimeout(() => controller.abort(), 90000);
    controller.signal.onabort = () => {
      void worker?.terminate();
      set(false);
      status("OCR stopped. Retry with a clearer scan.");
    };
    try {
      const { createWorker, OEM } = await import("tesseract.js");
      worker = await createWorker(language, OEM.LSTM_ONLY, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr/core.js",
        langPath: location.origin + "/ocr",
        workerBlobURL: false,
        cacheMethod: "none",
        errorHandler: () => controller.abort(),
      });
      if (controller.signal.aborted) return;
      const img = new Image();
      img.src = page.image;
      await img.decode();
      const { data } = await worker.recognize(img, {}, { blocks: true });
      const sx = page.width / img.naturalWidth,
        sy = page.height / img.naturalHeight;
      const lines = (data.blocks ?? [])
        .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
        .filter((l) => l.text.trim() && l.bbox.y1 > l.bbox.y0);
      if (!lines.length || lines.length > 1500) throw Error();
      if (controller.signal.aborted) return;
      save(
        lines.map(({ bbox: b, text, confidence }, i) => ({
          key: "ocr-" + i,
          text: text.trim(),
          font: "OCR " + language,
          ocrConfidence: confidence,
          x: b.x0 * sx,
          y: b.y0 * sy,
          w: (b.x1 - b.x0) * sx,
          h: (b.y1 - b.y0) * sy,
        })),
      );
      status(
        "Review recognized lines. Heights use image boxes and are approximate.",
      );
    } catch {
      status(
        "No reliable OCR result. Try a higher-resolution scan or another language.",
      );
    } finally {
      clearTimeout(timer);
      await worker?.terminate();
      set(false);
    }
  }
  return (
    <div className="stack">
      <select
        aria-label="OCR language"
        disabled={busy}
        value={language}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="eng">English</option>
        <option value="tam">Tamil</option>
        <option value="hin">Hindi</option>
      </select>
      <button onClick={() => (busy ? current.current?.abort() : void read())}>
        {busy ? "Cancel OCR" : "Run local OCR"}
      </button>
      <small role="status">
        {message ||
          "Estimates text on this image. Check words and numbers before use."}
      </small>
    </div>
  );
}
