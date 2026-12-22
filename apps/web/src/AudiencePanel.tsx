import { useState, useEffect, useMemo } from "react";
import {
  positions,
  parseSeats,
  sightline,
  type Changes,
  type Position,
} from "./audience";
import { json, save } from "./ui";

import {
  explain,
  clearPrefix,
  forget,
  preferenceSchema,
  recall,
  retrieve,
} from "./guidance";
import type { Page } from "./ingest";
import type { Project, Revision } from "./store";
import type { Edit } from "./Decisions";
import type { Strategy } from "./pipeline";
import { useAudience } from "./useAudience";
import { verifyCorrection, verifyTransition } from "./verify";
import { patchPackage, previewChanges, readPresentation } from "./presentation";
import "./audience.css";
import { SeatView } from "./SeatView";

export function useDeckAnalysis(v: Revision, pages: Page[], enabled: boolean) {
  const [weight, prefer] = useState(0.35),
    [maxGrowth, limit] = useState(75),
    [allowScreen, permit] = useState(false);
  const job = useMemo(
    () => ({
      pages: pages.map((page) => ({
        ...page,
        image: "",
        scene: page.scene && {
          ...page.scene,
          items: page.scene.items.map((s) => ({ ...s, image: undefined })),
        },
      })),
      room: v.room,
      seats: v.occupied ?? positions(v.room),
      locked: v.locked ?? [],
      maxGrowth,
      weight,
      allowScreen,
      changes: v.changes ?? {},
    }),
    [
      pages,
      v.room,
      v.occupied,
      v.locked,
      v.changes,
      maxGrowth,
      weight,
      allowScreen,
    ],
  );
  return { job, prefer, limit, permit, ...useAudience(job, enabled) };
}
type Props = {
  state: ReturnType<typeof useDeckAnalysis>;
  project: Project;
  edit: Edit;
  source: Page[];
  pages: Page[];
  index: number;
  isCurrent: () => boolean;
  select: (n: number) => void;
  file: File;
};
const pct = (n: number, total: number) => ((100 * n) / total).toFixed(1) + "%";
export function Audience({
  state,
  project,
  edit,
  source,
  pages,
  index,
  select,
  file,
  isCurrent,
}: Props) {
  const { job, result, prefer, permit, limit } = state;
  const { room, seats, weight, maxGrowth, allowScreen, locked, changes } = job;
  const grid = useMemo(() => positions(room), [room]);
  const [perspective, projectView] = useState(true);
  const [point, pick] = useState(0),
    [strategy, choose] = useState(0),
    [only, currentOnly] = useState(false);
  const [message, status] = useState(""),
    [error, warn] = useState(""),
    [busy, working] = useState(false),
    [query, search] = useState(""),
    [model, answer] = useState("");
  useEffect(() => clearPrefix, []);
  const [memory, remember] = useState(() => recall(project.id));
  const [preview, view] = useState<Page>();
  const c = result?.coverage,
    slide = c?.pages[index],
    active = Math.min(point, seats.length - 1),
    seat = seats[active],
    reading = slide?.seats[active];
  const option = result?.options[strategy] ?? result?.options[0];
  const page = pages[index];
  const isDeck = !!page.scene;
  const geometricPrompt = c?.below
    ? "small letter angle seat"
    : "design graphics contrast";
  const context = query || geometricPrompt;
  const revisions = Object.keys(changes).length;
  const custom = !!project.rev.occupied;
  useEffect(() => {
    choose(0);
    answer("");
  }, [job]);
  useEffect(() => {
    let alive = true;
    view(undefined);
    if (option && isDeck)
      void previewChanges([source[index]], option.changes)
        .then(([p]) => {
          if (alive) view(p);
        })
        .catch(() => {
          if (alive) warn("Unable to preview the proposed slide.");
        });
    return () => {
      alive = false;
    };
  }, [option, source, index, isDeck]);
  async function task(work: () => Promise<string>) {
    working(true);
    status("");
    warn("");
    try {
      status(await work());
    } catch (err) {
      warn(
        err instanceof Error
          ? err.message
          : "Unable to complete this operation.",
      );
    } finally {
      working(false);
    }
  }
  function apply(proposal: Strategy) {
    return task(async () => {
      const updates: Changes = { ...changes };
      for (const [key, size] of Object.entries(proposal.changes))
        if (
          !only ||
          room.screen !== proposal.screen ||
          page.scene?.items.some((s) => s.id === key)
        )
          updates[key] = size;
      const nextRoom = { ...room, screen: proposal.screen };
      if (
        Object.keys(updates).every((id) => updates[id] === changes[id]) &&
        nextRoom.screen === room.screen
      )
        throw Error("This slide has no eligible edits in this proposal.");
      if (locked.some((id) => changes[id] !== updates[id]))
        throw Error("A locked element was altered.");
      if (Object.keys(updates).length) {
        const candidate = await previewChanges(source, updates);
        verifyTransition(pages, candidate, room, nextRoom, seats);
        verifyCorrection(
          source,
          candidate,
          updates,
          locked.filter((id) => !changes[id]),
          nextRoom,
          seats,
        );
      } else verifyTransition(pages, pages, room, nextRoom, seats);
      if (!isCurrent())
        throw Error("Project changed. Review the latest proposal.");
      edit({ room: nextRoom, changes: updates });
      return "Revision applied. Check the updated coverage or use Undo.";
    });
  }
  function exportPptx() {
    return task(async () => {
      const output = await patchPackage(file, source, changes);
      const checked = await readPresentation(output, status);
      verifyCorrection(source, checked, changes, [], room, seats);
      if (!isCurrent())
        throw Error("Project changed. Review before exporting.");
      save(output.name, output);
      return "Export verified by reimport. Review the native layout in PowerPoint.";
    });
  }
  const shown = page.scene?.items ?? [];
  const irregular =
    custom &&
    seats.some(
      (s) =>
        !grid.some(
          (g) => g.id === s.id && g.x === s.x && g.z === s.z && g.eye === s.eye,
        ),
    );
  const customIds = new Set(seats.map((p) => p.id));
  const profile = project.rev.before;
  function setSeats(list: Position[]) {
    if (!list.length) {
      warn("Choose at least one occupied seat.");
      return;
    }
    warn("");
    pick(0);
    edit({ occupied: list });
  }
  return (
    <div className="audienceDesk">
      <aside className="stack">
        <h2>Occupied seats</h2>
        <p>
          Set the room in Room, choose occupied positions here, then check the
          smallest text across the deck.
        </p>
        <strong>{seats.length} positions</strong>
        <small>
          {custom
            ? "Explicit coordinates in metres. Reset to follow room edits."
            : "All grid seats · " + room.name + " demo geometry"}
        </small>
        <label>
          Fill from front{" "}
          <select
            aria-label="Audience size"
            value={custom ? "" : grid.length}
            onChange={(e) => setSeats(grid.slice(0, +e.target.value))}
          >
            <option value="" disabled>
              Custom
            </option>
            {grid.map((s, i) => (
              <option key={s.id} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        {irregular ? (
          <small>Custom layout in use. Reset to edit the room grid.</small>
        ) : (
          <div
            className="seatMap"
            style={{
              gridTemplateColumns: "repeat(" + room.cols + ",minmax(24px,1fr))",
            }}
          >
            {grid.map((p) => (
              <button
                key={p.id}
                title={p.id}
                disabled={irregular}
                aria-label={"Occupy " + p.id}
                aria-pressed={customIds.has(p.id)}
                onClick={() =>
                  setSeats(
                    customIds.has(p.id)
                      ? seats.filter((q) => q.id !== p.id)
                      : [...seats, p],
                  )
                }
              >
                {p.id}
              </button>
            ))}
          </div>
        )}
        <button
          onClick={() => {
            pick(0);
            edit({ occupied: undefined });
          }}
        >
          Reset to full room
        </button>
        {profile && (
          <button
            onClick={() => {
              edit({
                occupied: [
                  {
                    id: profile.name.slice(0, 48),
                    eye: room.eye,
                    z: profile.distanceM,
                    x: profile.offsetM,
                  },
                ],
                room: {
                  ...room,
                  screen: profile.screenWidthM,
                  width: Math.max(room.width, profile.screenWidthM + 1),
                },
              });
              pick(0);
            }}
          >
            Use measured position and width
          </button>
        )}
        <div className="wrap">
          <label className="file">
            Import seats
            <input
              type="file"
              accept=".json"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f)
                  void task(async () => {
                    if (f.size > 250000)
                      throw Error("Seat file exceeds 250 KB.");
                    try {
                      setSeats(parseSeats(JSON.parse(await f.text())));
                    } catch {
                      throw Error("Check the seat JSON format and unique IDs.");
                    }
                    return "Imported occupied coordinates.";
                  });
              }}
            />
          </label>
          <button onClick={() => json("seats.json", seats)}>
            Export seats
          </button>
        </div>
        <details>
          <summary>Irregular layouts and tiers</summary>
          <p>
            Use a JSON array. For each seat, set x from screen center, z
            perpendicular to the screen, and eye height including elevation.
            Mark a known obstruction with blocked. Omit aisles and empty seats.
          </p>
          <code>{'[{"id":"A1","x":-1,"z":8,"eye":1.2,"blocked":false}]'}</code>
        </details>
        <h3>Project preferences</h3>
        <small>
          Remember this room, attendance and weights in this browser for 30
          days. Applies to this project.
        </small>
        <button
          onClick={() =>
            void task(async () => {
              const saved = Date.now();
              const p = preferenceSchema.parse({
                version: 1,
                room,
                seats,
                saved,
                expires: saved + 30 * 86400000,
                maxGrowth,
                weight,
              });
              localStorage.setItem(
                "agentreach.preferences." + project.id,
                JSON.stringify(p),
              );
              remember(p);
              return "Preferences saved on this device.";
            })
          }
        >
          {memory ? "Update saved preferences" : "Remember preferences"}
        </button>
        {memory && (
          <>
            <small>
              Saved {new Date(memory.saved).toLocaleDateString()} · expires{" "}
              {new Date(memory.expires).toLocaleDateString()} ·{" "}
              {memory.seats.length} seats · target {memory.room.target}′
            </small>
            <div className="wrap">
              <button
                onClick={() => {
                  const p = recall(project.id);
                  if (!p) {
                    remember(undefined);
                    return;
                  }
                  edit({ occupied: p.seats, room: p.room });
                  prefer(p.weight);
                  limit(p.maxGrowth);
                }}
              >
                Restore
              </button>
              <button onClick={() => json("preferences.json", memory)}>
                Export
              </button>
              <button
                onClick={() => {
                  forget(project.id);
                  status("Saved preferences deleted.");
                  remember(undefined);
                }}
              >
                Forget
              </button>
            </div>
          </>
        )}
      </aside>
      <section className="stack">
        <div className="row">
          <h1>Audience analysis</h1>
          <select
            aria-label="Audience slide"
            value={index}
            onChange={(e) => select(+e.target.value)}
          >
            {pages.map((_, i) => (
              <option key={i} value={i}>
                Slide {i + 1}
              </option>
            ))}
          </select>
        </div>
        {error && <p role="alert">{error}</p>}
        <small role="status">{message}</small>
        {profile && (
          <p className="notice">
            This analysis uses the occupied coordinates and {room.screen} m
            screen. The individual inspector uses the imported baseline.
          </p>
        )}
        {state.error ? (
          <>
            <p role="alert">{state.error}</p>
            <button onClick={state.retry}>Retry</button>
          </>
        ) : !c ? (
          <button onClick={state.cancel}>Cancel analysis</button>
        ) : (
          slide &&
          reading && (
            <>
              <div className="deckStats">
                {[
                  ["Whole deck", pct(c.passed, seats.length)],
                  ["This slide", pct(slide.passed, seats.length)],
                  [
                    "Smallest angle",
                    c.minimum === null ? "Unknown" : c.minimum.toFixed(2) + "′",
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              <small>
                {c.passed} of {seats.length} seats meet {room.target}′ on all
                slides for supported text. {c.below} below-target combinations.{" "}
                {c.pages.filter((p) => p.unknown).length} slides with unknown
                positions. Obstructed seats cannot pass. Graphics, stroke detail
                and human recognition require separate review.
              </small>
              <div
                className="heat"
                style={{
                  gridTemplateColumns:
                    "repeat(" +
                    Math.min(room.cols, seats.length) +
                    ",minmax(45px,1fr))",
                }}
              >
                {slide.seats.map((s, i) => (
                  <button
                    key={seats[i].id}
                    className={s.pass === false ? "miss" : ""}
                    aria-pressed={active === i}
                    onClick={() => pick(i)}
                  >
                    {seats[i].id}
                    <small>
                      {seats[i].blocked
                        ? "Blocked"
                        : s.min === null
                          ? "?"
                          : (s.pass ? "✓ " : "↓ ") + s.min.toFixed(1) + "′"}
                    </small>
                  </button>
                ))}
              </div>
              <div className="row">
                <b>
                  {seat.id} · {reading.min?.toFixed(2) ?? "Unknown"}
                  {reading.min !== null ? "′" : ""}
                </b>
                {slide.worstIndex >= 0 && (
                  <button onClick={() => pick(slide.worstIndex)}>
                    Worst seat · {seats[slide.worstIndex].id}
                  </button>
                )}
              </div>
              {reading.worst !== null && (
                <p>
                  Smallest run “{page.blocks[reading.worst].text}” ·{" "}
                  {slide.elements[reading.worst].mm.toFixed(1)} mm ·{" "}
                  {sightline(
                    seat,
                    slide.elements[reading.worst],
                  ).distance.toFixed(2)}{" "}
                  m ·{" "}
                  {sightline(
                    seat,
                    slide.elements[reading.worst],
                  ).offAxis.toFixed(1)}
                  ° off normal
                </p>
              )}
              <label>
                <input
                  checked={perspective}
                  type="checkbox"
                  onChange={(e) => projectView(e.target.checked)}
                />{" "}
                View from {seat.id} · 65° horizontal field of view
              </label>
              <div className="pair">
                {[source[index], preview ?? page].map((p, i) =>
                  perspective ? (
                    <SeatView
                      key={i}
                      room={
                        i && option ? { ...room, screen: option.screen } : room
                      }
                      seat={seat}
                      image={p.image}
                      label={i ? (option ? "Proposed" : "Current") : "Original"}
                    />
                  ) : (
                    <div key={i}>
                      <small>
                        {i ? (preview ? "Proposed" : "Current") : "Original"}
                      </small>
                      <img
                        src={p.image}
                        alt={i ? "Adjusted slide" : "Source slide"}
                      />
                    </div>
                  ),
                )}
              </div>
              {isDeck && (
                <small>
                  Approximate rendering. Unmodeled objects stay in the source
                  package. Inspect native charts, masters, inherited formatting
                  and equations in PowerPoint.
                </small>
              )}
              <details>
                <summary>Slide elements and edit locks</summary>
                {shown.length ? (
                  shown.map((s) => (
                    <div key={s.id} className="row project">
                      <span>
                        {s.kind} · {s.text.slice(0, 90) || s.id}
                      </span>
                      {s.editable ? (
                        <label>
                          <input
                            type="checkbox"
                            checked={locked.includes(s.id)}
                            onChange={(e) =>
                              edit({
                                locked: e.target.checked
                                  ? [...locked, s.id]
                                  : locked.filter((x) => x !== s.id),
                              })
                            }
                          />{" "}
                          Lock
                        </label>
                      ) : (
                        <small>Preserved · manual review</small>
                      )}
                    </div>
                  ))
                ) : (
                  <p>Source pixels and PDF text are read-only.</p>
                )}
              </details>
              <details>
                <summary>Distribution and evidence</summary>
                <p>
                  Relative to {room.target}′ across supported text and visible
                  seats
                </p>
                {[
                  "Under 50%",
                  "50% to under 100%",
                  "100% to under 150%",
                  "150% or higher",
                ].map((s, i) => (
                  <div className="row" key={i}>
                    {s}
                    <meter max={Math.max(1, ...c.bins)} value={c.bins[i]} />
                    {c.bins[i]}
                  </div>
                ))}
              </details>
              <button
                onClick={() =>
                  json("audience-analysis.json", {
                    schemaVersion: 1,
                    room,
                    changes,
                    coverage: c,
                    targetUnit: "arcmin",
                    method:
                      "Estimated cap 0.70 em, centered fit. OCR uses line box proxy.",
                    slides: c.pages.map((p, i) => ({
                      slide: p.slide,
                      blocks: pages[i].blocks,
                      measurements: p.seats.map((s, j) =>
                        s.min === null
                          ? null
                          : p.elements.map((el) => sightline(seats[j], el)),
                      ),
                    })),
                  })
                }
                disabled={c.work > 150000}
              >
                Export seat measurements
              </button>
              {c.work > 150000 && (
                <button onClick={() => json("audience-summary.json", c)}>
                  Export summary · detailed file exceeds limit
                </button>
              )}
            </>
          )
        )}
      </section>
      <aside className="stack">
        <h2>Redesign</h2>
        <label>
          Maximum font increase · {maxGrowth}%
          <input
            type="range"
            value={maxGrowth}
            min={0}
            max={100}
            step={5}
            onChange={(e) => limit(+e.target.value)}
          />
        </label>
        <label>
          Effort weight · {weight.toFixed(2)}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={weight}
            onChange={(e) => prefer(+e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={allowScreen}
            onChange={(e) => permit(e.target.checked)}
          />{" "}
          Allow screen growth up to 30%
        </label>
        {result && (
          <>
            <small>
              Candidates evaluated · {result.considered}. Pareto choices ·{" "}
              {result.options.length}. Lower scores favor fewer edits and
              smaller remaining shortfalls.
            </small>
            {!option && (
              <p>
                {c?.below
                  ? "No supported edit improves these constraints. Review locks, enlarge the source labels or allow a larger screen."
                  : "Review unsupported content and blocked seats separately."}
              </p>
            )}
            {result.options.map((opt, i) => (
              <button
                key={i}
                className="alternative"
                aria-pressed={opt === option}
                onClick={() => choose(i)}
              >
                {opt.name}
                <small>
                  {opt.minimum.toFixed(2)}′ · {opt.passed}/{seats.length} seats
                  · score {opt.score.toFixed(3)}
                </small>
              </button>
            ))}
            {option && (
              <>
                <small>
                  {option.below} remaining below target. Check projected cap
                  height to confirm the assumed size.
                </small>
                {isDeck && option.screen === room.screen && (
                  <label>
                    <input
                      type="checkbox"
                      checked={only}
                      onChange={(e) => currentOnly(e.target.checked)}
                    />{" "}
                    Apply fonts to this slide only
                  </label>
                )}
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void apply(option)}
                >
                  Apply verified changes
                </button>
              </>
            )}
            {isDeck && (
              <button disabled={busy} onClick={() => void exportPptx()}>
                {revisions ? "Export corrected PPTX" : "Export preserved PPTX"}
              </button>
            )}
            <h3>Activity and evidence</h3>
            <small
              data-testid="analysis-activity"
              data-worker={result.ms}
              data-geometry={result.geometryMs}
              data-cached={String(state.cached)}
              data-elapsed={state.elapsed}
            >
              {result.trace.join(" → ")} ·{" "}
              {state.cached ? "Reused" : "Computed"} in{" "}
              {state.elapsed?.toFixed(1)} ms · {state.hits} cache hits /{" "}
              {state.misses} misses · {(state.bytes / 1024).toFixed(0)} KiB
              estimated serialized size
            </small>
            <input
              aria-label="Search evidence"
              placeholder="Search evidence"
              disabled={busy}
              value={query}
              maxLength={100}
              onChange={(e) => {
                search(e.target.value);
                answer("");
              }}
            />
            {retrieve(context).map((r) => (
              <div key={r.id}>
                <p>{r.advice}</p>
                <a href={r.url} target="_blank" rel="noreferrer">
                  {r.title} ↗
                </a>
              </div>
            ))}
            {!retrieve(context).length ? (
              <small>No matching source.</small>
            ) : (
              <button
                disabled={busy}
                onClick={() =>
                  void task(async () => {
                    const response = await explain(
                      context,
                      result.coverage.below,
                      AbortSignal.timeout(15000),
                    );
                    if (isCurrent()) answer(response.draft);
                    return (
                      response.cache +
                      " · on-device draft · verify against cited guidance."
                    );
                  })
                }
              >
                Explain with on-device model
              </button>
            )}
            {model && <p>{model}</p>}
          </>
        )}
      </aside>
    </div>
  );
}
