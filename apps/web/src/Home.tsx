import { useState } from "react";
import {
  ArrowUpRight,
  Box,
  LockKeyhole,
  ScanEye,
  ChevronRight,
} from "lucide-react";
import { Floor, Instrument } from "./Room";
import { rooms, seatName, seats, selected, type Room } from "./geometry";
import { Brand, Demo } from "./ui";
import { Chart } from "./Chart";
import auditorium from "./assets/auditorium.png";

function Hall({ r, set }: { r: Room; set: (r: Room) => void }) {
  const s = selected(r),
    x = 730 - (540 * r.row) / (r.rows - 1) + s.x * 22,
    y = 490 - (172 * r.row) / (r.rows - 1) + s.x * 13;
  const elevation =
    (Math.asin((r.bottom + (r.screen * 9) / 32 - r.eye) / s.distance) * 180) /
    Math.PI;
  return (
    <div className="instrument hall">
      <div className="row tools">
        <span className="live">
          <i />
          Interactive geometry demonstration
        </span>
        <small>HALL A · {elevation.toFixed(1)}° ELEVATION</small>
      </div>
      <div className="photo">
        <img
          src={auditorium}
          alt="Illustrated auditorium with a sightline from the selected seat to the projection screen"
        />
        <svg viewBox="0 0 1376 768" aria-hidden="true">
          <g stroke="#56dcc2" fill="none" strokeWidth="3">
            <path
              d={"M" + x + " " + y + "L1110 233V308Z"}
              fill="#56dcc218"
              strokeDasharray="8 7"
            />
            <path d={"M" + x + " " + y + "L1110 270"} />
            <circle cx="1110" cy="270" r="13" />
            <path d="M1089 270h42M1110 249v42" />
            <circle cx={x} cy={y} r="28" strokeOpacity=".45" />
            <rect
              x={x - 11}
              y={y - 11}
              width="22"
              height="22"
              transform={"rotate(45 " + x + " " + y + ")"}
              fill="#063e36"
              strokeWidth="5"
            />
          </g>
        </svg>
        <label className="hud seat">
          Selected seat
          <select
            value={seatName(r)}
            onChange={(e) => {
              const t = seats(r)[e.target.selectedIndex];
              set({ ...r, row: t.row, col: t.col });
            }}
          >
            {seats(r).map((t) => (
              <option key={seatName(t)}>{seatName(t)}</option>
            ))}
          </select>
        </label>
        <div className="metrics" aria-live="polite">
          <div className="hud">
            Distance
            <strong data-testid="distance">{s.distance.toFixed(2)} m</strong>
          </div>
          <div className="hud">
            Angular height<strong>{s.angle.toFixed(2)}′</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
export function Home() {
  const [r, set] = useState(rooms[0]),
    [orbit, show] = useState(false);
  return (
    <main className="shell home" id="product">
      <div className="hero">
        <div className="pitch stack">
          <span className="eyebrow live">
            <i />
            Environmental Visual Intelligence
          </span>
          <h1>
            Looks clear here.
            <br />
            But what about <span>the back row?</span>
          </h1>
          <p>
            Measure how presentations perform beyond your screen. Identify
            visual degradation, optimize legibility, and verify changes in the
            room.
          </p>
          <div className="wrap actions">
            <a href="/workspace/new" className="btn primary">
              Analyze a presentation <ArrowUpRight />
            </a>
            <a href="/lab" className="btn">
              Explore the interactive lab
            </a>
          </div>
          <div className="pair">
            {(
              [
                ["glyph", "Letter height", 12, 90, "mm"],
                ["target", "Design target", 2, 36, "arcmin"],
              ] as const
            ).map(([k, label, min, max, unit]) => (
              <label className="dial" key={k}>
                <span className="row">
                  {label}
                  <b>
                    {r[k].toFixed(1)} {unit}
                  </b>
                </span>
                <input
                  type="range"
                  aria-label={label}
                  min={min}
                  max={max}
                  value={r[k]}
                  onChange={(e) => set({ ...r, [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
        </div>
        <div>
          {orbit ? (
            <Instrument hero r={r} set={set} />
          ) : (
            <Hall r={r} set={set} />
          )}
          <div className="row caption">
            <Demo />
            <button onClick={() => show(!orbit)}>
              <Box />
              {orbit ? "Illustrated view" : "Explore in 3D"}
            </button>
          </div>
        </div>
      </div>
      <div id="process" className="row phases">
        {["Measure", "Understand", "Optimize", "Verify"].map((label, i) => (
          <a
            key={label}
            href={["/calibrate", "/lab", "/workspace", "/docs#verify"][i]}
          >
            <b>0{i + 1}</b> {label} {i !== 3 && <ChevronRight />}
          </a>
        ))}
        <small>Calculated geometry · {r.rows * r.cols} seats</small>
      </div>
      <div className="pair features">
        <section>
          <div className="row">
            <h2>Source-vs-Projected Split</h2>
            <small>01 / OPTICS</small>
          </div>
          <p>
            Drag the divider to compare the source with a fixed illustration of
            blur and contrast loss.
          </p>
          <Chart />
        </section>
        <section>
          <div className="row">
            <h2>Seating Heatmap</h2>
            <small>02 / GEOMETRY</small>
          </div>
          <p>
            Select a seat to update the sightline. Seat {seatName(r)} measures{" "}
            {selected(r).angle.toFixed(2)}′ against your {r.target}′ target.
          </p>
          <Floor r={r} set={set} />
        </section>
        <section>
          <ScanEye />
          <h2>Provenance &amp; Uncertainty</h2>
          <p>
            Trace each result to its source. A calculated angle describes letter
            size at a seat. Recognition still needs evidence from viewers.
          </p>
          <a href="/research">Explore research →</a>
        </section>
        <section>
          <LockKeyhole />
          <h2>Local-First Privacy</h2>
          <p>
            Analyze files in this browser and keep your original intact.
            Transfer a room profile separately from your deck.
          </p>
          <a href="/settings">Manage local storage →</a>
        </section>
      </div>
      <footer className="wrap">
        <Brand />
        <a href="/lab">Interactive Lab</a>
        <a href="/research">Research</a>
        <a href="/docs">Documentation</a>
        <a href="/settings">Privacy</a>
        <a href="/docs#accessibility">Accessibility</a>
      </footer>
    </main>
  );
}
