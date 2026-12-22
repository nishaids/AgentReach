import { forget } from "./guidance";
import { original, persistFile, release } from "./originals";
import { openDB } from "idb";
import type { Page } from "./ingest";
import { rooms, type Room } from "./geometry";
import type { Profile } from "../../../packages/contracts/profile";
export type Revision = {
  room: Room;
  before?: Profile;
  after?: Profile;
  intervention: string;
  confirmed: boolean;
  revised: boolean;
  changes?: import("./audience").Changes;
  locked?: string[];
  occupied?: import("./audience").Position[];
  ocr?: Record<number, Page["blocks"]>;
};
export type Project = {
  schemaVersion: 1;
  id: string;
  name: string;
  updated: string;
  archived: boolean;
  isDemo: boolean;
  count: number;
  rev: Revision;
  past: Revision[];
  future: Revision[];
  version: number;
};
export type DocumentData = { file: File; pages: Page[] };
const open = () =>
  openDB("agentreach", 1, {
    upgrade(db) {
      db.createObjectStore("projects");
      db.createObjectStore("documents");
    },
  });
export async function projects(): Promise<Project[]> {
  return (await (await open()).getAll("projects")).sort((a, b) =>
    b.updated.localeCompare(a.updated),
  );
}
export async function load(id: string): Promise<[Project, DocumentData]> {
  const db = await open();
  const [p, d] = await Promise.all([
    db.get("projects", id),
    db.get("documents", id),
  ]);
  if (!p || !d || p.schemaVersion !== 1)
    throw Error(
      "Project unavailable in this browser. Reimport the original file.",
    );
  return [p, { ...d, file: await original(id, d.file) }];
}
export async function create(d: DocumentData, demo: boolean, copy?: Project) {
  const id = crypto.randomUUID();
  const project: Project = {
    schemaVersion: 1,
    name: d.file.name,
    count: d.pages.length,
    isDemo: demo,
    archived: false,
    rev: { room: rooms[0], intervention: "", confirmed: false, revised: false },
    past: [],
    future: [],
    ...copy,
    id,
    version: 1,
    updated: new Date().toISOString(),
  };
  const file = await persistFile(id, d.file);
  try {
    const db = await open(),
      tx = db.transaction(["projects", "documents"], "readwrite");
    await Promise.all([
      tx.objectStore("projects").add(project, id),
      tx.objectStore("documents").add({ ...d, file }, id),
      tx.done,
    ]);
  } catch (e) {
    if (!(file instanceof File)) await release(id);
    throw e;
  }
  return id;
}
export async function update(p: Project) {
  const db = await open(),
    tx = db.transaction("projects", "readwrite");
  const latest = await tx.store.get(p.id);
  if (latest?.version !== p.version - 1)
    throw Error(
      "Revision conflict. Export your report, then reopen the project.",
    );
  await tx.store.put(p, p.id);
  await tx.done;
}
export async function remove(id?: string) {
  const db = await open(),
    tx = db.transaction(["projects", "documents"], "readwrite");
  for (const key of ["projects", "documents"]) {
    const s = tx.objectStore(key);
    if (id) await s.delete(id);
    else await s.clear();
  }
  await tx.done;
  forget(id);
  await release(id);
}
