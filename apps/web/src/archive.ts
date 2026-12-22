// OOXML uses classic ZIP. Read the central directory before allocating member data.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});
function crc(bytes: Uint8Array) {
  let n = -1;
  for (const b of bytes) n = (n >>> 8) ^ crcTable[(n ^ b) & 255];
  return ~n >>> 0;
}
const decoder = new TextDecoder("utf-8", { fatal: true });
export type Parts = Record<string, Uint8Array>;
const MiB = 1024 * 1024;
function check(ok: boolean): asserts ok {
  if (!ok)
    throw Error(
      "Unsupported or damaged PowerPoint archive. Save as a standard, unencrypted PPTX.",
    );
}
export async function unpack(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = (p: number) => v.getUint16(p, true),
    u32 = (p: number) => v.getUint32(p, true);
  const end = bytes.length - 22;
  check(
    end >= 0 &&
      bytes.length <= 25 * MiB &&
      u32(end) === 0x06054b50 &&
      u32(end + 4) === 0 &&
      u16(end + 20) === 0,
  );
  const count = u16(end + 10);
  let pos = u32(end + 16),
    total = 0;
  const directory = pos;
  check(
    count > 0 &&
      count <= 2048 &&
      count === u16(end + 8) &&
      pos + u32(end + 12) === end,
  );
  const parts: Parts = Object.create(null),
    names = new Set<string>();
  for (let i = 0; i < count; i++) {
    check(u32(pos) === 0x02014b50);
    const method = u16(pos + 10),
      compressed = u32(pos + 20),
      length = u32(pos + 24),
      local = u32(pos + 42),
      nameSize = u16(pos + 28);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameSize));
    check(
      nameSize > 0 &&
        nameSize <= 512 &&
        !names.has(name.toLowerCase()) &&
        !/[\\:\x00-\x1f]|^\/|(?:^|\/)\.\.?(?:\/|$)|(?:^|\/)(?:__proto__|constructor|prototype)(?:\/|$)/i.test(
          name,
        ),
    );
    names.add(name.toLowerCase());
    if (
      /(?:vbaProject|activeX|_xmlsignatures|oleObject|\.exe$|\.dll$)/i.test(
        name,
      )
    )
      throw Error(
        "Active, embedded executable or signed PowerPoint content is unsupported.",
      );
    total += length;
    check(
      total <= 72 * MiB &&
        length <= (/\.(xml|rels)$/i.test(name) ? 4 : 20) * MiB &&
        length <= Math.max(MiB, compressed * 200),
    );
    check(
      (method === 0 || method === 8) &&
        !(u16(pos + 8) & 1) &&
        u32(local) === 0x04034b50 &&
        u16(local + 8) === method &&
        !(u16(local + 6) & 1),
    );
    check(
      u16(local + 26) === nameSize &&
        decoder.decode(bytes.subarray(local + 30, local + 30 + nameSize)) ===
          name,
    );
    const start = local + 30 + nameSize + u16(local + 28);
    check(start + compressed <= directory);
    const raw = bytes.slice(start, start + compressed);
    let data: Uint8Array = raw;
    if (method === 8) {
      data = new Uint8Array(length);
      const stream = new Blob([raw])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"))
        .getReader();
      let offset = 0;
      for (;;) {
        const chunk = await stream.read();
        if (chunk.done) break;
        if (offset + chunk.value.length > length) {
          await stream.cancel();
          check(false);
        }
        data.set(chunk.value, offset);
        offset += chunk.value.length;
      }
      check(offset === length);
    }
    check(data.length === length && crc(data) === u32(pos + 16));
    if (/\.(xml|rels)$/i.test(name)) {
      const xml = decoder.decode(data);
      if (/<!DOCTYPE|<!ENTITY|\0/i.test(xml))
        throw Error("Unsupported XML declarations in presentation.");
      if (
        /\.rels$/i.test(name) &&
        /TargetMode\s*=\s*["']External/i.test(xml) &&
        !name.startsWith("ppt/slides/")
      )
        throw Error(
          "External resources in this package require offline conversion.",
        );
    }
    parts[name] = data;
    pos += 46 + nameSize + u16(pos + 30) + u16(pos + 32);
  }
  check(pos === end);
  return parts;
}
