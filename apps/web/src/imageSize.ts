export class ImportError extends Error {}
export function imageSize(bytes: Uint8Array, mime: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png") return [view.getUint32(16), view.getUint32(20)];
  if (mime === "image/webp") {
    const type = String.fromCharCode(...bytes.slice(12, 16));
    if (type === "VP8X")
      return [24, 27].map((i) => 1 + (view.getUint32(i, true) & 0xffffff));
    if (type === "VP8L") {
      const packed = view.getUint32(21, true);
      return [1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff)];
    }
    if (type === "VP8 ")
      return [26, 28].map((i) => view.getUint16(i, true) & 0x3fff);
  }
  if (mime === "image/jpeg") {
    for (let i = 2; i + 9 < bytes.length && bytes[i] === 255;) {
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      )
        return [view.getUint16(i + 5), view.getUint16(i + 3)];
      const length = view.getUint16(i);
      if (length < 2 || marker === 0xda) break;
      i += length;
    }
  }
  throw new ImportError(
    "Unsupported image header. Export a new PNG and retry.",
  );
}
