import { openDB } from "idb";
import { Profile } from "../../../packages/contracts/profile";
import { records } from "../../../packages/contracts/records";
import { solve, checkPair } from "./analysis";
import { detect } from "./corrections";
import type { Page } from "./ingest";
import type { Room } from "./geometry";

type Evidence = Omit<
  ReturnType<typeof records.EvidenceReference.parse>,
  "schemaVersion"
>;
export class Registry {
  private sources = new Map<string, Evidence>();
  add(item: Evidence) {
    const record = records.EvidenceReference.parse({
      ...item,
      schemaVersion: 1,
    });
    if (
      !/^(https:|local:)/.test(record.url) ||
      !Number.isFinite(Date.parse(record.retrievedAt)) ||
      !record.claim.trim()
    )
      throw Error("Incomplete source");
    this.sources.set(item.id, record);
  }
  revoke(id: string) {
    this.sources.delete(id);
  }
  search(text: string) {
    const words = text.trim().toLowerCase().split(/\s+/);
    return Array.from(this.sources.values())
      .filter((x) => {
        const content = [x.title, x.claim, x.publisher, x.id]
          .join(" ")
          .toLowerCase();
        return words.every((w) => content.includes(w));
      })
      .map((x) => ({ ...x }));
  }
}
type Key = {
  documentHash: string;
  page: number;
  room: Room;
  revisionId: string;
  method: string;
  profileRevision?: string;
};
export function cacheRun(size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 512) throw RangeError();
  const entries = new Map<string, unknown>();
  const stats = { hits: 0, misses: 0 };
  function run<T>(input: Key, work: () => T): T {
    const key = JSON.stringify(input);
    if (entries.has(key)) {
      stats.hits++;
      return structuredClone(entries.get(key)) as T;
    }
    stats.misses++;
    const value = work();
    if (entries.size >= size) entries.delete(entries.keys().next().value!);
    entries.set(key, structuredClone(value));
    return value;
  }
  return Object.assign(run, { stats, clear: () => entries.clear() });
}
const db = () =>
  openDB("agentreach-consented-v1", 1, {
    upgrade(d) {
      d.createObjectStore("profiles");
    },
  });
export const memory = {
  async remember(profile: Profile, confirmed: boolean) {
    if (!confirmed) throw Error("Consent required");
    const p = Profile.parse(profile);
    await (await db()).add("profiles", p, p.revisionId);
  },
  async list() {
    return (await (await db()).getAll("profiles")).map((p) => Profile.parse(p));
  },
  async forget(revision?: string) {
    const d = await db();
    if (revision === undefined) await d.clear("profiles");
    else await d.delete("profiles", revision);
  },
};

type Pair = {
  before: Profile;
  after: Profile;
  confirmed: boolean;
  intervention: string;
};
export function orchestrate(
  page: Page,
  room: Room,
  pageNumber: number,
  pair?: Pair,
) {
  const stages = ["INGESTED"];
  const valid = [page.width, page.height, room.target, room.screen].every(
    (n) => Number.isFinite(n) && n > 0,
  );
  if (!valid || page.blocks.length > 10000)
    throw RangeError("Invalid source geometry");
  stages.push("INPUT_VALIDATED");
  const before = pair ? Profile.parse(pair.before) : undefined;
  const issues = detect(page, room, pageNumber, before);
  stages.push("SOURCE_ANALYZED");
  if (pair) stages.push("MEASUREMENT_VALIDATED");
  const mode = before?.capture ? "CONTROLLED_MEASUREMENT" : "GEOMETRY_ONLY";
  stages.push("MODEL_SELECTED", "ISSUES_IDENTIFIED");
  // Never silently round an imported seat to the modeled grid.
  const choices = before ? null : solve(page, room);
  if (choices?.best)
    stages.push(
      "STRATEGIES_GENERATED",
      "OPTIMIZED",
      "INDEPENDENTLY_VERIFIED",
      "PRESENTED",
    );
  else stages.push(choices?.status ?? "GRID_UNAVAILABLE");
  let outcome: string | null = null;
  if (pair) {
    const after = Profile.parse(pair.after);
    stages.push("REMEASURED");
    outcome = checkPair(
      before!,
      after,
      pair.confirmed && !!pair.intervention.trim(),
    );
    stages.push("VERIFIED_OR_INCONCLUSIVE");
  }
  return { stages, mode, issues, choices, outcome, recognition: null };
}
