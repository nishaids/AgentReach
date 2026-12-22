/** PDF viewport points or raster pixels, relative to the top left. */
export type Page = {
  scene?: import("./presentation").Scene;
  image: string;
  width: number;
  height: number;
  blocks: {
    key?: string;
    ocrConfidence?: number;
    text: string;
    x: number;
    y: number;
    w: number;
    h: number;
    font: string;
    /** PDF em size before viewport clipping or bounding-box rotation. */
    em?: number;
    /** Extrema ratio within this box. Includes background and intersecting marks. */
    contrast?: number;
  }[];
  /** Full page sRGB extrema ratio. Never interpret as text contrast. */
  contrast: number | null;
};

export type Reply =
  { progress: string } | { pages: Page[] } | { error: string };

export async function ingest(
  file: File,
  progress: (message: string) => void,
): Promise<Page[]> {
  if (!file.size || file.size > 25 * 1024 * 1024)
    throw new Error(
      "Choose a nonempty PPTX, PDF or image up to 25 MiB. Your original is unchanged.",
    );
  if (
    /\.pptx$/i.test(file.name) ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    const { readPresentation } = await import("./presentation");
    return readPresentation(file, progress);
  }
  if (!globalThis.Worker || !globalThis.OffscreenCanvas)
    throw new Error(
      "This browser lacks background rendering. Open the original in a current browser.",
    );
  progress("Checking file locally…");
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./ingest.worker.ts", import.meta.url), {
      type: "module",
    });
    const timer = setTimeout(
      () => fail("Import timed out. Split the original into smaller files."),
      90_000,
    );
    function close() {
      clearTimeout(timer);
      worker.terminate();
    }
    function fail(message: string) {
      close();
      reject(new Error(message));
    }
    worker.onerror = () =>
      fail(
        "Local rendering failed. Reload and try a smaller copy of the original.",
      );
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ("progress" in data) progress(data.progress);
      else if ("error" in data) fail(data.error);
      else if ("pages" in data) {
        close();
        resolve(data.pages);
      }
    };
    worker.postMessage(file);
  });
}
