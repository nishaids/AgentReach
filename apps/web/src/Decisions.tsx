import { useMemo, useState } from "react";
import { analyze, checkPair, solve } from "./analysis";
import { seatName } from "./geometry";
import type { Revision, Project } from "./store";
import type { Page } from "./ingest";
import { ProfileInput, Capture } from "./Library";
import { Field } from "./Room";
import { Demo, json, save } from "./ui";
export type Edit = (r: Partial<Revision>) => void;
export function Measures({
  v,
  edit,
  verify,
}: {
  v: Revision;
  edit: Edit;
  verify: boolean;
}) {
  return (
    <div className="stack decision">
      <h2>{verify ? "Verify an intervention" : "Room measurements"}</h2>
      <p>
        Project the{" "}
        <a href="/calibrate" target="_blank" rel="noreferrer">
          AR1 target
        </a>
        . Import a baseline, change one condition and capture again in the same
        session. Only the baseline supplies the slide geometry.
      </p>
      {(["before", "after"] as const).map((key) => {
        const p = v[key];
        return (
          <div className="block" key={key}>
            <h3>{key === "before" ? "Baseline" : "Repeat capture"}</h3>
            {p && (
              <>
                <Capture p={p} />
                <div className="wrap">
                  <button onClick={() => json(key + ".json", p)}>
                    Export profile
                  </button>
                  <button
                    onClick={() => edit({ [key]: undefined, confirmed: false })}
                  >
                    Detach
                  </button>
                </div>
              </>
            )}
            <ProfileInput
              label={"Import " + key}
              choose={(file) => {
                if (
                  !p ||
                  confirm(
                    "Replace " +
                      p.revisionId +
                      " with " +
                      file.revisionId +
                      "? Previous version stays in local history.",
                  )
                )
                  edit({ [key]: file, confirmed: false });
              }}
            />
          </div>
        );
      })}
      <label>
        What changed?
        <input
          value={v.intervention}
          maxLength={200}
          onChange={(e) =>
            edit({ intervention: e.target.value, confirmed: false })
          }
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={v.confirmed}
          onChange={(e) => edit({ confirmed: e.target.checked })}
        />{" "}
        I checked framing, focus, exposure, illumination and display settings.
        Only the recorded intervention changed.
      </label>
      <Pair v={v} />
    </div>
  );
}
function Pair({ v }: { v: Revision }) {
  const a = v.before,
    b = v.after;
  if (!a?.capture || !b?.capture)
    return <p>Two controlled captures are needed for comparison.</p>;
  return (
    <div className="stack">
      <b>{checkPair(a, b, !!v.intervention.trim() && v.confirmed)}</b>
      <span>
        Contrast Δ {(b.capture.contrast - a.capture.contrast).toFixed(3)} ·
        Detail Δ {(b.capture.detail - a.capture.detail).toFixed(3)}
      </span>
      <small>
        {v.intervention} · Exploratory ±0.02 deadband. Check venue, device,
        session, position and capture order. Opposing changes are inconclusive.
        These are camera differences only.
      </small>
    </div>
  );
}
export function Optimize({
  page,
  v,
  edit,
}: {
  page: Page;
  v: Revision;
  edit: Edit;
}) {
  const [move, m] = useState(3),
    [grow, g] = useState(30),
    [unc, u] = useState(0),
    [weight, w] = useState(0.7);
  const r = v.room;
  const result = useMemo(
    () => solve(page, r, move, grow, unc, weight),
    [page, r, move, grow, unc, weight],
  );
  const [choice, choose] = useState("");
  const key = (a: (typeof result.all)[number]) => a.move + "-" + a.grow;
  const active = result.options.find((a) => key(a) === choice) ?? result.best;
  const max = Math.max(r.target, ...result.all.map((a) => a.angle));
  const plot = (a: (typeof result.all)[number]) => [
    12 + a.cost * 254,
    143 - (a.angle / max) * 130,
  ];
  const ordered = [...result.options].sort((a, b) => a.cost - b.cost);
  return (
    <div className="solver">
      <aside>
        <h2>Optimize &amp; Redesign</h2>
        <small className="tag">{result.status}</small>
        <h3>Pareto frontier</h3>
        <svg
          viewBox="0 0 280 158"
          role="img"
          aria-label="Minimum angle versus effort, with feasible Pareto choices highlighted"
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={"M12 " + (143 - i * 32.5) + "h254"}
              stroke="var(--edge)"
              strokeDasharray="3 4"
            />
          ))}
          <path
            d={"M12 " + (143 - (r.target / max) * 130) + "h254"}
            stroke="var(--warning)"
          />
          <polyline
            points={ordered.map((a) => plot(a).join(",")).join(" ")}
            stroke="var(--mint)"
            fill="none"
          />
          {result.all.map((a) => (
            <circle
              key={key(a)}
              cx={plot(a)[0]}
              cy={plot(a)[1]}
              r={a === active ? 7 : 4}
              fill={
                a === active
                  ? "var(--ink)"
                  : ordered.includes(a)
                    ? "var(--mint)"
                    : "var(--dim)"
              }
            >
              <title>
                {a.angle.toFixed(2)}′ · {a.cost.toFixed(2)} effort
              </title>
            </circle>
          ))}
        </svg>
        <small>
          ↑ Minimum angle · Effort →<br />
          Target {r.target}′ · Scale 0–{max.toFixed(1)}′
        </small>
        <h3>Constraints &amp; weights</h3>
        {v.before && (
          <p className="warning">
            The search uses the modeled seating grid. Your imported position
            stays separate. Detach it in Measurements to apply a room change.
          </p>
        )}
        <p>
          Minimize the change needed for every extracted run on this slide to
          reach {r.target}′. The PDF stays unchanged. Confirm available seats,
          screen space and permissions before acting.
        </p>
        <Field
          label="Move forward up to"
          value={move}
          change={m}
          min={0}
          max={3}
          step={1}
          unit="rows"
        />
        <Field
          label="Allow larger screen"
          value={grow}
          change={g}
          min={0}
          max={30}
          step={10}
          unit="%"
        />
        <Field
          label="Cap ratio sensitivity"
          value={unc}
          change={u}
          min={0}
          max={0.3}
          step={0.05}
          unit="±"
        />
        <Field
          label="Effort weight"
          value={weight}
          change={w}
          min={0}
          max={1}
          step={0.1}
          unit=""
        />
        <small>
          {result.all.length} configurations · {result.options.length} Pareto
          choices. Effort averages rows / 3 and growth / 30. Remaining weight
          favors larger angular size. A lower score wins.
        </small>
      </aside>
      <div className="stack strategies">
        <div className="row">
          <h2>Compare strategies</h2>
          <small>{result.options.length} feasible choices</small>
        </div>
        <div className="options">
          {result.options.map((a, i) => (
            <button
              key={key(a)}
              aria-pressed={a === active}
              onClick={() => choose(key(a))}
            >
              <b>
                {String.fromCharCode(65 + i)} ·{" "}
                {i === 0
                  ? "Recommended"
                  : a === ordered[0]
                    ? "Least effort"
                    : a === ordered.at(-1)
                      ? "Largest angle"
                      : "Alternative"}
              </b>
              <strong>{a.angle.toFixed(2)}′</strong>
              <small>
                {seatName(a.space)} · {a.space.screen.toFixed(2)} m screen
                <br />
                Score {a.score.toFixed(3)}
              </small>
            </button>
          ))}
        </div>
        <div className="pair">
          {[result.all[0], active].map((a, i) => (
            <div key={i} className="stack">
              <b>
                {i ? "Proposed" : "Current"} ·{" "}
                {a ? a.angle.toFixed(2) + "′" : "Unavailable"}
              </b>
              {a && (
                <>
                  <div className="previewSlide">
                    <img
                      src={page.image}
                      alt={
                        i ? "Proposed relative size" : "Current relative size"
                      }
                      style={{
                        width:
                          Math.min(
                            100,
                            (100 * a.angle) / (active?.angle || a.angle || 1),
                          ) + "%",
                      }}
                    />
                  </div>
                  <small>
                    Seat {seatName(a.space)} · Range{" "}
                    {a.range.map((x) => x.toFixed(2)).join("–")}′
                  </small>
                </>
              )}
            </div>
          ))}
        </div>
        <small>
          Illustration scaled by minimum angular height. Source content is
          unchanged.
        </small>
      </div>
      <aside>
        <h3>Minimum additional measurement</h3>
        {!result.ask && (
          <p>No extra measurement requested for the current assumptions.</p>
        )}
        {result.ask && (
          <p className="warning">
            Measure the projected capital height. The assumed 0.70 ± {unc} em
            can change feasibility or the best choice.
          </p>
        )}
        {!result.best && (
          <p>
            {page.blocks.length
              ? "Try a less restricted seating plan or enlarge small text in the source."
              : "No text geometry. Use a text PDF or measure a letter in the lab."}
          </p>
        )}
        <h3>Reversible revision</h3>
        {active && (
          <>
            <p>
              Move forward {active.move} rows · Increase screen width by{" "}
              {active.grow}%.
            </p>
            <button
              className="primary"
              disabled={!!v.before || !active.cost}
              onClick={() => {
                edit({ room: active.space });
                choose("");
              }}
            >
              {active.cost ? "Apply to model" : "Target already met"}
            </button>
            <small>Undo restores the previous configuration.</small>
          </>
        )}
        <details>
          <summary>All alternatives and rejection reasons</summary>
          {result.all.map((a, i) => (
            <p key={i}>
              {seatName(a.space)} / +{a.grow}% · {a.angle.toFixed(2)}′ ·{" "}
              {a.state} ·{" "}
              {a.state === "SATISFIED"
                ? result.options.includes(a)
                  ? "Pareto"
                  : "Dominated"
                : "Goal unconfirmed"}
            </p>
          ))}
        </details>
        <small>
          Test the physical setup with a repeat capture. This search does not
          optimize contrast or predict recognition.
        </small>
      </aside>
    </div>
  );
}
export function Report({
  coverage,
  project,
  pages,
}: {
  coverage?: import("./audience").Coverage;
  project: Project;
  pages: Page[];
}) {
  const v = project.rev,
    r = v.room;
  const rows = pages.map((p, i) => {
    const runs = analyze(p, r, v.before);
    const first = runs[0];
    return {
      page: i + 1,
      text: first?.text ?? "Unknown",
      mm: first?.mm ?? null,
      arcmin: first?.angle ?? null,
      below: first ? runs.filter((x) => x.small).length : null,
      low: first ? runs.filter((x) => x.low).length : null,
      range: p.contrast,
    };
  });
  const csv = () =>
    save(
      "analysis.csv",
      new Blob(
        [
          [
            "page,mm,arcmin,below,low,range",
            ...rows.map((x) =>
              [x.page, x.mm, x.arcmin, x.below, x.low, x.range].join(","),
            ),
          ].join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
  return (
    <div className="reportLayout">
      <aside className="noprint">
        <h2>Verification</h2>
        <small className="tag">
          {v.before?.capture ? "Baseline capture" : "Geometry only"}
        </small>
        <h3>Before / After</h3>
        <table>
          <thead>
            <tr>
              <th>Camera</th>
              <th>Before</th>
              <th>After</th>
            </tr>
          </thead>
          <tbody>
            {(["contrast", "detail"] as const).map((metric) => (
              <tr key={metric}>
                <td>{metric}</td>
                <td>{v.before?.capture?.[metric].toFixed(3) ?? "—"}</td>
                <td>{v.after?.capture?.[metric].toFixed(3) ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pair v={v} />
        <a href={"/workspace/" + project.id + "/verify"}>Review captures →</a>
        <h3>Export evidence</h3>
        <div className="wrap noprint">
          <button className="primary" onClick={() => print()}>
            Print / PDF
          </button>
          <button
            onClick={() =>
              json("report.json", {
                schemaVersion: 1,
                revision: project.version,
                updated: project.updated,
                configuration: v,
                coverage,
                rows,
                method: "endpoint_v1",
                assumption: "0.70 em, centered fit, 16:9. Uncalibrated.",
              })
            }
          >
            JSON
          </button>
          <button onClick={csv}>CSV</button>
        </div>
        <small>Exports may contain extracted text and venue details.</small>
      </aside>
      <div className="paper">
        <article className="stack">
          <h2>Evidence &amp; Verification Report</h2>
          <h3>{project.name}</h3>
          <small>
            Revision {project.version} · {project.updated} ·{" "}
            {project.isDemo ? "Sample document" : "User document"}
          </small>
          <h3>01 / Venue &amp; conditions</h3>
          {v.before ? (
            <Capture p={v.before} />
          ) : (
            <>
              <Demo />
              <span>
                {r.name} · {seatName(r)} · {r.screen} m screen
              </span>
            </>
          )}
          <h3>02 / Calculated geometry</h3>
          {coverage && (
            <p>
              Across the occupied layout, {coverage.passed} of{" "}
              {coverage.positions.length} positions meet the target on every
              page for supported text. Minimum angular height{" "}
              {coverage.minimum?.toFixed(2) ?? "unknown"} arcmin.{" "}
              {coverage.pages.filter((s) => s.unknown).length} pages have
              unknowns. Per-page table below uses the individual inspector
              position.
            </p>
          )}
          {pages.some((p) => p.scene) && (
            <p>
              PowerPoint text coverage includes explicitly sized supported text
              boxes. Inspect native graphics, inherited styles and other content
              separately.
            </p>
          )}
          <p>
            Calculated minimum angular span per page, using a centered 16∶9 fit
            and an assumed 0.70 em capital height. Below counts text runs under
            your {r.target}′ target. Low counts rendered box ranges under 3∶1.
            Both thresholds are exploratory.
          </p>
          <table>
            <caption>Smallest angular text and issue counts</caption>
            <thead>
              <tr>
                {["Page", "Text", "mm", "arcmin", "Below", "Low"].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.page}>
                  <td>{x.page}</td>
                  <td>{x.text}</td>
                  <td>{x.mm?.toFixed(1) ?? "?"}</td>
                  <td>{x.arcmin?.toFixed(2) ?? "?"}</td>
                  <td>{x.below ?? "?"}</td>
                  <td>{x.low ?? "?"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>03 / Recommendations &amp; limitations</h3>
          <p>
            Inspect flagged text at presentation size. Increase small labels or
            move forward, improve weak color pairs, then remeasure. Text
            extraction can miss image content. Pixel ranges include background
            marks. Human recognition is unknown. Insufficient evidence for
            calibrated confidence.
          </p>
          <h3>04 / Intervention &amp; verification</h3>
          {v.after && <Capture p={v.after} />}
          <Pair v={v} />
        </article>
      </div>
    </div>
  );
}
