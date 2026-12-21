import cutaway from "./assets/cutaway.png";
import { lazy, Suspense, useCallback, useState } from "react";
import {
  Box,
  Grid2X2,
  RotateCcw,
  ScanLine,
  Armchair,
  Ruler,
  TriangleRight,
  Maximize2,
} from "lucide-react";
import { rooms, type Room, seatName, seats, selected } from "./geometry";
import { profileFor } from "../../../packages/contracts/profile";
import { json, Demo } from "./ui";
const Scene = lazy(() => import("./Scene"));
type Props = { r: Room; set: (r: Room) => void };
export function Floor({ r, set, heat = true }: Props & { heat?: boolean }) {
  return (
    <div className="floor">
      <svg viewBox="0 0 100 4" aria-label="Screen" role="img">
        <path
          d="M25 3 Q50 0 75 3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
        />
      </svg>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(" + r.cols + ",1fr)",
          gap: 4,
        }}
      >
        {seats(r).map((s) => (
          <button
            key={seatName(s)}
            title={seatName(s) + " · " + s.angle.toFixed(2) + " arcmin"}
            aria-label={
              "Seat " +
              seatName(s) +
              " · " +
              s.angle.toFixed(2) +
              " arcmin" +
              (heat ? " · rounded " + s.angle.toFixed(0) : "")
            }
            className={heat && s.angle < r.target ? "below" : ""}
            aria-pressed={s.row === r.row && s.col === r.col}
            onClick={() => set({ ...r, row: s.row, col: s.col })}
          >
            {heat ? s.angle.toFixed(0) : seatName(s)}
          </button>
        ))}
      </div>
      <small>
        {heat
          ? "Rounded arcmin · striped seats fall below the target"
          : "Modeled seats · choose a position"}
      </small>
    </div>
  );
}
export function Instrument({
  r,
  set,
  hero = false,
  image,
  lab = false,
}: { lab?: boolean; hero?: boolean; image?: string } & Props) {
  const [failed, fail] = useState(false),
    [flat, plan] = useState(false),
    [heat, color] = useState(lab),
    [guides, show] = useState(true),
    [reset, bump] = useState(0);
  const [overview, illustrate] = useState(lab),
    [table, toggle] = useState(false);
  const [view, camera] = useState<
    "overview" | "front" | "back" | "top" | "seat"
  >("overview");
  const onFail = useCallback(() => fail(true), []);
  const pick = useCallback(
    (row: number, col: number) => set({ ...r, row, col }),
    [r, set],
  );
  const s = selected(r),
    two = flat || failed;
  return (
    <div className={"instrument " + (hero ? "heroInstrument" : "")}>
      {lab && (
        <div className="wrap modes">
          {(["overview", "front", "back", "seat", "top"] as const).map(
            (key, i) => (
              <button
                key={key}
                aria-pressed={
                  i === 0 ? overview : !overview && !two && view === key
                }
                disabled={failed && i > 0}
                onClick={() => {
                  illustrate(i === 0);
                  plan(false);
                  camera(key);
                }}
              >
                {
                  [
                    "Room Overview",
                    "Front Row",
                    "Back Row",
                    "Selected Seat",
                    "Aerial",
                  ][i]
                }
              </button>
            ),
          )}
          <button
            aria-pressed={two && !overview}
            onClick={() => {
              illustrate(false);
              plan(true);
            }}
          >
            2D Map
          </button>
        </div>
      )}
      <div className="row tools">
        <span className="live">
          <i />
          {hero
            ? "Interactive geometry demonstration"
            : lab
              ? "Audience Visibility Heatmap"
              : r.name}
        </span>
        <div className="row">
          <button
            title="Measurement guides"
            aria-pressed={guides}
            onClick={() => show(!guides)}
            disabled={two || overview}
          >
            <ScanLine />
          </button>
          <button
            title="Reset view"
            onClick={() => {
              illustrate(false);
              camera("overview");
              bump(reset + 1);
              plan(false);
            }}
          >
            <RotateCcw />
          </button>
          <button
            title="Expand room"
            onClick={(e) =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : e.currentTarget.closest(".instrument")?.requestFullscreen?.()
            }
          >
            <Maximize2 />
          </button>
        </div>
      </div>
      <div className="stage">
        {overview ? (
          <div className="photo cutaway">
            <img
              src={cutaway}
              alt="Illustrated auditorium with modeled seat locations"
            />
            <svg viewBox="0 0 1376 768" aria-hidden="true">
              {seats(r).map((t) => {
                const x =
                    755 - (t.row * 488) / (r.rows - 1) + (t.x / r.width) * 255,
                  y =
                    523 - (t.row * 109) / (r.rows - 1) + (t.x / r.width) * 190,
                  active = t.row === r.row && t.col === r.col;
                return (
                  <g
                    key={seatName(t)}
                    transform={"translate(" + x + " " + y + ")"}
                    onClick={() => pick(t.row, t.col)}
                  >
                    {active && (
                      <path
                        d={"M0 0L" + (1050 - x) + " " + (346 - y)}
                        pointerEvents="none"
                        stroke="#56dcc2"
                        strokeWidth="3"
                      />
                    )}
                    <circle
                      r={active ? 15 : Math.min(10, 95 / r.cols)}
                      fill={
                        active
                          ? "#fff"
                          : heat && t.angle < r.target
                            ? "#edab5b"
                            : "#56dcc2"
                      }
                      stroke="#061c20"
                      strokeWidth="3"
                    />
                    {heat && t.angle < r.target && (
                      <path d="M-6 0H6" stroke="#282220" strokeWidth="4" />
                    )}
                    <title>{seatName(t)}</title>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : two ? (
          <Floor r={r} set={set} heat={heat || (hero && failed)} />
        ) : (
          <Suspense fallback={<span>Preparing room…</span>}>
            <Scene
              room={r}
              onSeat={pick}
              heat={heat}
              guides={guides}
              view={view}
              reset={reset}
              image={image}
              onFail={onFail}
            />
          </Suspense>
        )}
      </div>
      <div className="row stageBar">
        <div className="row">
          {!failed && (
            <button
              onClick={() => {
                plan(overview ? false : !flat);
                illustrate(false);
              }}
            >
              {flat || overview ? <Box /> : <Grid2X2 />}
              {flat || overview ? "3D" : "2D"}
            </button>
          )}
          {!hero && (
            <button aria-pressed={heat} onClick={() => color(!heat)}>
              Heatmap
            </button>
          )}
          {!two && !overview && (
            <select
              aria-label="Camera view"
              value={view}
              onChange={(e) => camera(e.target.value as typeof view)}
            >
              <option value="overview">Overview</option>
              <option value="top">Aerial</option>
              <option value="front">Front row</option>
              <option value="back">Back row</option>
              <option value="seat">Seat view</option>
            </select>
          )}
        </div>
        {failed ? (
          <small>2D fallback</small>
        ) : (
          <small>
            {overview
              ? heat
                ? "Illustration · Minus marks seats below target"
                : "Illustration · Select a seat"
              : two
                ? "Select a seat"
                : "Drag to orbit · Select a seat"}
          </small>
        )}
      </div>
      {lab && (
        <div className="row readTitle">
          <b>Live Optical Readout</b>
          <button aria-expanded={table} onClick={() => toggle(!table)}>
            {table ? "Hide table" : "View as Data Table"}
          </button>
        </div>
      )}
      {table && (
        <div className="tableBox">
          <table>
            <thead>
              <tr>
                <th>Seat</th>
                <th>Distance</th>
                <th>Angle</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {seats(r).map((t) => (
                <tr key={seatName(t)}>
                  <td>
                    <button onClick={() => pick(t.row, t.col)}>
                      {seatName(t)}
                    </button>
                  </td>
                  <td>{t.distance.toFixed(2)} m</td>
                  <td>{t.angle.toFixed(2)}′</td>
                  <td>{t.angle < r.target ? "Below" : "Meets"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="readings" aria-live="polite">
        <div>
          <small>
            <Armchair />
            Position
          </small>
          <select
            aria-label="Audience seat"
            value={seatName(r)}
            onChange={(e) => {
              const t = seats(r).find((s) => seatName(s) === e.target.value)!;
              pick(t.row, t.col);
            }}
          >
            {seats(r).map((t) => (
              <option key={seatName(t)}>{seatName(t)}</option>
            ))}
          </select>
        </div>
        <div>
          <small>
            <Ruler />
            Viewing distance
          </small>
          <strong data-testid="distance">{s.distance.toFixed(2)} m</strong>
        </div>
        <div>
          <small>
            <TriangleRight />
            Angular height
          </small>
          <strong>{s.angle.toFixed(2)}′</strong>
        </div>
      </div>
    </div>
  );
}
export function Field({
  label,
  value,
  min,
  max,
  change,
  step = 0.1,
  unit = "m",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  change: (v: number) => void;
}) {
  const [draft, edit] = useState<string | null>(null);
  return (
    <div>
      <label className="field">
        {label}
        <input
          type="number"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={draft ?? value}
          onChange={(e) => edit(e.target.value)}
          onBlur={(e) => {
            const v = e.target.valueAsNumber;
            if (v >= min && v <= max && (step !== 1 || Number.isInteger(v))) {
              change(v);
              edit(null);
            } else {
              e.target.reportValidity();
              edit(null);
            }
          }}
          required
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        {unit}
      </label>
      <input
        type="range"
        aria-label={"Adjust " + label}
        step={step}
        min={min}
        max={max}
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
    </div>
  );
}
export function Controls({ r, set }: Props) {
  return (
    <>
      <div className="wrap">
        {rooms.map((p) => (
          <button
            key={p.name}
            aria-pressed={p.name === r.name}
            onClick={() => set(p)}
          >
            {p.name}
          </button>
        ))}
      </div>
      {(
        [
          [
            "width",
            "Room width",
            Math.ceil(Math.max(5, r.screen + 1, r.cols * 0.85) * 10) / 10,
            24,
          ],
          [
            "depth",
            "Room depth",
            Math.ceil(Math.max(6, r.rows * 1.32) * 10) / 10,
            36,
          ],
          ["screen", "Screen width", 1, Math.min(r.width - 1, 12)],
          ["bottom", "Screen base", 0.5, 3],
          ["eye", "Eye height", 0.8, 2],
          ["rows", "Rows", 2, Math.min(16, Math.floor(r.depth / 1.32))],
          ["cols", "Columns", 2, Math.min(18, Math.floor(r.width / 0.85))],
          ["glyph", "Letter height", 1, 500],
          ["target", "Design target", 1, 120],
        ] as const
      ).map(([k, l, min, max]) => (
        <Field
          key={k}
          label={l}
          min={min}
          max={max}
          step={["rows", "cols"].includes(k) ? 1 : k === "eye" ? 0.05 : 0.1}
          unit={
            k === "target"
              ? "arcmin"
              : k === "glyph"
                ? "mm"
                : ["rows", "cols"].includes(k)
                  ? ""
                  : "m"
          }
          value={r[k]}
          change={(v) =>
            set({
              ...r,
              [k]: v,
              row: k === "rows" ? Math.min(v - 1, r.row) : r.row,
              col: k === "cols" ? Math.min(v - 1, r.col) : r.col,
            })
          }
        />
      ))}
      <small>16∶9 screen · modeled center letter · target set by you</small>
      <button onClick={() => json("room.json", profileFor(r, true))}>
        Export profile
      </button>
    </>
  );
}
export function Lab() {
  const [r, set] = useState(rooms[0]);
  return (
    <main className="shell labPage">
      <div className="row">
        <h1>Auditorium Lab</h1>
        <a href="/calibrate">Calibrate display →</a>
      </div>
      <div className="lab">
        <div>
          <Instrument lab r={r} set={set} />
          <p>
            Seat {seatName(r)} · {selected(r).oblique.toFixed(1)}° off normal. A{" "}
            {r.glyph} mm letter subtends {selected(r).angle.toFixed(2)} arcmin.
            This is calculated geometry. Human recognition remains unknown.
          </p>
        </div>
        <aside>
          <div className="row">
            <h2>Room dimensions</h2>
            <small>SI UNITS</small>
          </div>
          <Demo />
          <Controls r={r} set={set} />
        </aside>
      </div>
    </main>
  );
}
