import { zipSync, strToU8 } from "fflate";
import { unpack, type Parts } from "./archive";
import type { Page } from "./ingest";
import type { Changes } from "./audience";
export type Shape = {
  id: string;
  kind: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  size: number;
  face: string;
  bold: boolean;
  italic: boolean;
  color: string;
  fill: string;
  align: string;
  anchor: string;
  mx: number;
  my: number;
  editable: boolean;
  image?: string;
};
export type Scene = {
  version: 1;
  part: string;
  background: string;
  items: Shape[];
};
const NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const all = (n: Element | Document, name: string) =>
  Array.from(n.getElementsByTagNameNS("*", name));
const first = (n: Element | Document | undefined, name: string) =>
  n?.getElementsByTagNameNS("*", name)[0];
function ensure(ok: unknown): asserts ok {
  if (!ok)
    throw Error(
      "PowerPoint validation failed. Check slide structure or export a local PDF for review.",
    );
}
const decoder = new TextDecoder("utf-8", { fatal: true });
function xml(data: Uint8Array) {
  ensure(data);
  const doc = new DOMParser().parseFromString(
    decoder.decode(data),
    "application/xml",
  );
  ensure(
    !first(doc, "parsererror") && doc.getElementsByTagName("*").length <= 40000,
  );
  return doc;
}
function links(parts: Parts, part: string) {
  const dir = part.slice(0, part.lastIndexOf("/") + 1),
    file = part.slice(dir.length);
  const rel = parts[dir + "_rels/" + file + ".rels"];
  const result = new Map<string, string>();
  if (rel)
    for (const item of all(xml(rel), "Relationship")) {
      const target = item.getAttribute("Target") || "",
        id = item.getAttribute("Id");
      if (item.getAttribute("TargetMode") === "External") {
        ensure(
          item.getAttribute("Type")?.endsWith("/hyperlink") &&
            /^(https?:|mailto:)/i.test(target),
        );
        continue;
      }
      const url = new URL(target, "https://local.invalid/" + part);
      ensure(id && !result.has(id) && url.origin === "https://local.invalid");
      result.set(id, decodeURIComponent(url.pathname.slice(1)));
    }
  return result;
}
const color = (n?: Element) => {
  const v = first(n, "srgbClr")?.getAttribute("val");
  return v && /^[a-f0-9]{6}$/i.test(v) ? "#" + v : "";
};
function value(n: Element | undefined, attr: string, otherwise = 0) {
  const v = Number(n?.getAttribute(attr) ?? otherwise);
  ensure(Number.isFinite(v) && Math.abs(v) < 1e10);
  return v;
}
function shapes(doc: Document) {
  const tree = first(doc, "spTree");
  ensure(tree);
  const nodes = Array.from(tree.children).filter(
    (n) => !["nvGrpSpPr", "grpSpPr"].includes(n.localName),
  );
  ensure(nodes.length <= 600);
  return nodes;
}
function identity(n: Element, part: string, i: number) {
  return part + "#" + (first(n, "cNvPr")?.getAttribute("id") || "other" + i);
}
function describe(n: Element, part: string, i: number): Shape {
  const tr = first(n, "xfrm"),
    offset = first(tr, "off"),
    extent = first(tr, "ext");
  const runs = all(n, "r"),
    font = first(runs[0], "rPr"),
    body = first(n, "bodyPr"),
    para = first(n, "pPr");
  const size = value(font, "sz") / 100,
    rotation = value(tr, "rot") / 60000;
  const text = all(n, "t")
    .map((t) => t.textContent)
    .join("");
  const kind = first(n, "tbl")
    ? "table"
    : first(n, "chart")
      ? "chart"
      : first(n, "oMath")
        ? "equation"
        : n.localName === "pic"
          ? "image"
          : n.localName === "grpSp"
            ? "group"
            : n.localName === "sp" && text
              ? "text"
              : "graphic";
  const face = first(font, "latin")?.getAttribute("typeface") || "sans-serif";
  const editable =
    kind === "text" &&
    !!tr &&
    !!body &&
    !!offset &&
    !!extent &&
    runs.length === 1 &&
    all(n, "p").length === 1 &&
    all(n, "t").length === 1 &&
    size >= 1 &&
    size < 180 &&
    !rotation &&
    ![
      "ph",
      "br",
      "fld",
      "buChar",
      "buAutoNum",
      "normAutofit",
      "spAutoFit",
      "custGeom",
      "spLocks",
      "effectLst",
      "scene3d",
    ].some((k) => first(n, k)) &&
    !["flipH", "flipV"].some((k) => tr.hasAttribute(k)) &&
    !body.hasAttribute("vert") &&
    !value(body, "rot") &&
    !value(para, "marL") &&
    !value(para, "indent") &&
    !font?.hasAttribute("baseline") &&
    !font?.hasAttribute("spc") &&
    (!first(n, "prstGeom") ||
      first(n, "prstGeom")?.getAttribute("prst") === "rect") &&
    text.trim().length > 0 &&
    text.length <= 500;
  const sp = first(n, "spPr");
  return {
    id: identity(n, part, i),
    kind,
    text,
    size,
    rotation,
    face,
    bold: ["1", "true"].includes(font?.getAttribute("b") || ""),
    italic: ["1", "true"].includes(font?.getAttribute("i") || ""),
    editable,
    x: value(offset, "x") / 12700,
    y: value(offset, "y") / 12700,
    w: value(extent, "cx") / 12700,
    h: value(extent, "cy") / 12700,
    mx:
      Math.max(0, value(body, "lIns", 91440), value(body, "rIns", 91440)) /
      12700,
    my:
      Math.max(0, value(body, "tIns", 45720), value(body, "bIns", 45720)) /
      12700,
    color: color(first(font, "solidFill")),
    fill: color(first(sp, "solidFill")),
    align: para?.getAttribute("algn") || "l",
    anchor: body?.getAttribute("anchor") || "t",
  };
}
export function canvasFont(item: Shape, size: number) {
  return (
    (item.italic ? "italic " : "") +
    (item.bold ? "bold " : "") +
    size +
    'px "' +
    item.face.replace(/[^\p{L}\d _-]/gu, "") +
    '", sans-serif'
  );
}
function textPosition(item: Shape) {
  const center = item.align === "ctr",
    right = item.align === "r";
  return {
    x: item.x + (center ? item.w / 2 : right ? item.w - item.mx : item.mx),
    y:
      item.y +
      (item.anchor === "ctr"
        ? item.h / 2
        : item.anchor === "b"
          ? item.h - item.my - item.size * 0.6
          : item.my + item.size * 0.6),
  };
}
export function render(
  page: Page,
  changes: Changes = {},
  images = new Map<string, ImageBitmap>(),
): Page {
  const scene = page.scene;
  if (!scene) return page;
  const canvas = document.createElement("canvas"),
    k = 1440 / Math.max(page.width, page.height);
  canvas.width = Math.ceil(page.width * k);
  canvas.height = Math.ceil(page.height * k);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(k, k);
  ctx.fillStyle = scene.background;
  ctx.fillRect(0, 0, page.width, page.height);
  const blocks: Page["blocks"] = [];
  for (const s of scene.items) {
    if (s.w <= 0 || s.h <= 0) continue;
    const size = changes[s.id] ?? s.size;
    ctx.save();
    if (s.rotation) {
      ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
      ctx.rotate((s.rotation * Math.PI) / 180);
      ctx.translate(-s.x - s.w / 2, -s.y - s.h / 2);
    }
    if (s.fill) {
      ctx.fillStyle = s.fill;
      ctx.fillRect(s.x, s.y, s.w, s.h);
    }
    const img = s.image && images.get(s.image);
    if (img) ctx.drawImage(img, s.x, s.y, s.w, s.h);
    else if (s.kind === "text" && size > 0 && size < 1000) {
      ctx.font = canvasFont(s, size);
      ctx.textBaseline = "middle";
      ctx.fillStyle = s.color || "#202733";
      ctx.textAlign =
        s.align === "ctr" ? "center" : s.align === "r" ? "right" : "left";
      const pos = textPosition({ ...s, size });
      ctx.fillText(s.text, pos.x, pos.y);
      if (s.editable) {
        const w = ctx.measureText(s.text).width;
        blocks.push({
          key: s.id,
          text: s.text,
          font: s.face,
          em: size,
          x: pos.x - (s.align === "ctr" ? w / 2 : s.align === "r" ? w : 0),
          y: pos.y - size / 2,
          w,
          h: size,
        });
      }
    } else {
      ctx.fillStyle = "#e5eaf0";
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.fillStyle = "#435365";
      ctx.font = "12px sans-serif";
      ctx.fillText(s.kind + " · review in PowerPoint", s.x + 3, s.y + 15, s.w);
    }
    ctx.restore();
  }
  return { ...page, blocks, image: canvas.toDataURL("image/png") };
}
export async function readPresentation(
  file: File,
  progress: (msg: string) => void,
) {
  const parts = await unpack(new Uint8Array(await file.arrayBuffer()));
  const part = "ppt/presentation.xml",
    root = xml(parts[part]),
    rel = links(parts, part),
    dimensions = first(root, "sldSz");
  ensure(
    first(xml(parts["[Content_Types].xml"]), "Override") &&
      decoder
        .decode(parts["[Content_Types].xml"])
        .includes("presentationml.presentation.main+xml"),
  );
  const width = value(dimensions, "cx") / 12700,
    height = value(dimensions, "cy") / 12700;
  ensure(Math.min(width, height) >= 50 && Math.max(width, height) <= 5000);
  const ids = all(root, "sldId"),
    pages: Page[] = [],
    used = new Set<string>();
  ensure(ids.length > 0 && ids.length <= 80);
  let budget = 0;
  for (const id of ids) {
    const path = rel.get(id.getAttributeNS(NS, "id") || "");
    ensure(path && /^ppt\/slides\/[^/]+\.xml$/.test(path) && !used.has(path));
    used.add(path);
    const doc = xml(parts[path]),
      nodes = shapes(doc),
      refs = links(parts, path);
    const images = new Map<string, ImageBitmap>();
    let encoded = 0;
    const items = nodes.map((n, i) => describe(n, path, i));
    ensure(new Set(items.map((s) => s.id)).size === items.length);
    for (const [i, item] of items.entries()) {
      if (item.kind === "image") {
        const src = refs.get(
          first(nodes[i], "blip")?.getAttributeNS(NS, "embed") || "",
        );
        const bytes = src && parts[src];
        if (bytes && /\.(png|jpe?g)$/i.test(src) && bytes.length <= 6e6) {
          const { imageSize } = await import("./imageSize");
          try {
            const [w, h] = imageSize(
              bytes,
              /png$/i.test(src) ? "image/png" : "image/jpeg",
            );
            if (
              w * h <= 12000000 &&
              Math.max(w, h) <= 10000 &&
              w > 0 &&
              h > 0 &&
              images.size < 12 &&
              encoded + bytes.length * 1.34 + budget < 48 * 1024 * 1024
            ) {
              const blob = new Blob([bytes.slice()]);
              item.image = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = reject;
                reader.readAsDataURL(blob);
              });
              encoded += item.image.length;
              images.set(
                item.image,
                await createImageBitmap(blob, {
                  resizeWidth: Math.max(
                    1,
                    Math.round(w * Math.min(1, 1200 / Math.max(w, h))),
                  ),
                }),
              );
            }
          } catch {
            delete item.image;
          }
        }
      }
    }
    const background = color(first(doc, "bg")) || "#ffffff";
    const page = render(
      {
        width,
        height,
        blocks: [],
        contrast: null,
        image: "",
        scene: { version: 1, part: path, items, background },
      },
      {},
      images,
    );
    for (const img of images.values()) img.close();
    images.clear();
    budget += JSON.stringify(page).length;
    ensure(budget <= 48 * 1024 * 1024);
    pages.push(page);
    progress("Reading PowerPoint slide " + pages.length + " of " + ids.length);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return pages;
}
export async function previewChanges(pages: Page[], changes: Changes) {
  const result: Page[] = [];
  for (const page of pages) {
    if (!page.scene?.items.some((s) => changes[s.id])) {
      result.push(page);
      continue;
    }
    const bitmaps = new Map<string, ImageBitmap>();
    try {
      for (const item of page.scene.items)
        if (item.image)
          bitmaps.set(
            item.image,
            await createImageBitmap(
              new Blob([
                Uint8Array.from(atob(item.image.split(",")[1]), (c) =>
                  c.charCodeAt(0),
                ),
              ]),
            ),
          );
      result.push(render(page, changes, bitmaps));
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close();
    }
  }
  return result;
}
const serialize = (doc: Document) => new XMLSerializer().serializeToString(doc);
export async function patchPackage(
  file: File,
  pages: Page[],
  changes: Changes,
) {
  const source = await unpack(new Uint8Array(await file.arrayBuffer())),
    parts = { ...source };
  const pending = new Set(Object.keys(changes));
  for (const page of pages) {
    const scene = page.scene;
    ensure(scene);
    if (!scene.items.some((s) => pending.has(s.id))) continue;
    const doc = xml(source[scene.part]);
    shapes(doc).forEach((node, i) => {
      const item = describe(node, scene.part, i);
      if (!pending.has(item.id)) return;
      const size = changes[item.id];
      ensure(
        item.editable &&
          size > item.size &&
          size <= 180 &&
          Number.isFinite(size) &&
          item.text === scene.items[i].text,
      );
      first(node, "rPr")!.setAttribute("sz", String(Math.round(size * 100)));
      pending.delete(item.id);
    });
    parts[scene.part] = strToU8(serialize(doc));
  }
  ensure(!pending.size);
  const output = zipSync(parts, { level: 4 });
  const check = await unpack(output);
  ensure(Object.keys(check).length === Object.keys(source).length);
  for (const [name, original] of Object.entries(source)) {
    const actual = check[name];
    if (original === parts[name]) {
      ensure(
        actual?.length === original.length &&
          actual.every((v, i) => v === original[i]),
      );
      continue;
    }
    const old = xml(original),
      fresh = xml(actual),
      prior = shapes(old);
    shapes(fresh).forEach((n, i) => {
      const key = identity(n, name, i);
      if (changes[key]) {
        const props = first(n, "rPr")!;
        ensure(value(props, "sz") === Math.round(changes[key] * 100));
        props.setAttribute("sz", first(prior[i], "rPr")!.getAttribute("sz")!);
      }
    });
    ensure(serialize(old) === serialize(fresh));
  }
  return new File([output.slice()], "Corrected-" + file.name, {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
