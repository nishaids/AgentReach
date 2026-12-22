import { useState, useEffect } from "react";
import { z } from "zod";
import { projects, remove, type Project } from "./store";
import { memory } from "./coordination";
import { ProfileInput, Capture } from "./Library";
import type { Profile } from "../../../packages/contracts/profile";
import { json } from "./ui";
import { LockKeyhole, Database, ChartSpline } from "lucide-react";

const ratio = z.number().min(0).max(1);
const evaluation = z.object({
  schemaVersion: z.literal(1),
  source: z.string().max(100),
  task: z.string().max(80),
  n: z.int().positive(),
  models: z.record(
    z.string().max(60),
    z.object({
      accuracy: ratio,
      brier: ratio,
      ece: ratio,
      calibration: z
        .array(
          z.object({
            predicted: ratio,
            observed: ratio,
            n: z.int().positive(),
          }),
        )
        .max(100),
    }),
  ),
});
function Research() {
  const [data, set] = useState<z.infer<typeof evaluation>>(),
    [model, pick] = useState(""),
    [err, warn] = useState("");
  const points = data?.models[model]?.calibration ?? [];
  return (
    <div className="console">
      <div className="stack">
        <div className="pair">
          {[
            [
              "A",
              "Calculated geometry",
              "Seat distance, angular span and projected size.",
              "/lab",
            ],
            [
              "B",
              "Controlled capture",
              "Compare reference patches from Android.",
              "/transfer",
            ],
            [
              "C",
              "Experimental evaluation",
              "Inspect local research outputs below.",
              "#experiments",
            ],
            [
              "D",
              "Validated recognition",
              "Locked until human validation is available.",
              "",
            ],
          ].map(([code, title, desc, url]) => (
            <section key={code} className="block">
              <div className="row">
                <small className="tag">MODE {code}</small>
                {url ? <a href={url}>Open ↗</a> : <LockKeyhole />}
              </div>
              <h3>{title}</h3>
              <p>{desc}</p>
            </section>
          ))}
        </div>
        <div className="block" id="experiments">
          <div className="wrap">
            <h2>Experiment results</h2>
            <label className="file">
              Import evaluation JSON
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    if (f.size > 5 * 1024 * 1024) throw Error();
                    const run = evaluation.parse(JSON.parse(await f.text())),
                      first = Object.keys(run.models)[0];
                    if (!first || Object.keys(run.models).length > 100)
                      throw Error();
                    set(run);
                    pick(first);
                    warn("");
                  } catch {
                    warn(
                      "Choose a v1 evaluation with model metrics and calibration bins, up to 5 MiB.",
                    );
                  }
                }}
              />
            </label>
          </div>
          {err && <p role="alert">{err}</p>}
          {data ? (
            <>
              <small>
                {data.source} · {data.task} · n = {data.n}
              </small>
              <div className="tableBox">
                <table>
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Accuracy</th>
                      <th>Brier</th>
                      <th>ECE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(data.models).map(([key, m]) => (
                      <tr key={key}>
                        <td>
                          <button
                            aria-pressed={model === key}
                            onClick={() => pick(key)}
                          >
                            {key}
                          </button>
                        </td>
                        <td>{m.accuracy.toFixed(3)}</td>
                        <td>{m.brier.toFixed(3)}</td>
                        <td>{m.ece.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p>
              Open an evaluation.json export to compare models. Imported
              experiments stay in memory until you leave this page.
            </p>
          )}
        </div>
      </div>
      <aside className="block">
        <ChartSpline />
        <h2>Calibration curve</h2>
        <small>{model || "Awaiting evaluation"} · Observed vs. predicted</small>
        <svg
          role="img"
          aria-label="Calibration plot with ideal diagonal"
          viewBox="0 0 240 240"
        >
          <path d="M20 10V220H230" stroke="var(--dim)" fill="none" />
          <path d="M20 220L230 10" stroke="var(--dim)" strokeDasharray="4 4" />
          <polyline
            points={points
              .map((b) =>
                [20 + b.predicted * 210, 220 - b.observed * 210].join(","),
              )
              .join(" ")}
            stroke="var(--mint)"
            fill="none"
          />
          {points.map((b, i) => (
            <circle
              key={i}
              cx={20 + b.predicted * 210}
              cy={220 - b.observed * 210}
              r="4"
              fill="var(--mint)"
            >
              <title>
                {b.predicted} → {b.observed} · n={b.n}
              </title>
            </circle>
          ))}
        </svg>
        <small>
          Both axes span 0 to 1. The dashed diagonal marks perfect calibration.
        </small>
        <p className="notice">
          Research only. Synthetic results cannot establish human recognition
          performance.
        </p>
      </aside>
    </div>
  );
}
function Local({ venues }: { venues: boolean }) {
  const [list, set] = useState<Project[]>([]),
    [profiles, remember] = useState<Profile[]>([]),
    [size, show] = useState<number>(),
    [error, warn] = useState("");
  async function refresh() {
    try {
      set(await projects());
      remember(await memory.list());
      show((await navigator.storage?.estimate?.())?.usage);
    } catch {
      warn("Browser storage unavailable. Check site permissions.");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function change(fn: () => Promise<void>) {
    try {
      await fn();
      warn("");
      await refresh();
    } catch {
      warn(
        "Storage change failed. Check for a duplicate revision or browser storage restrictions.",
      );
    }
  }
  return (
    <div className="console">
      <div className="stack">
        {error && <p role="alert">{error}</p>}
        <section className="block">
          <h2>{venues ? "Venue memory lineage" : "Saved projects"}</h2>
          {!list.length && <p>No projects saved in this browser.</p>}
          {list.map((p) => (
            <details key={p.id}>
              <summary>
                {p.name} · Revision {p.version}
              </summary>
              {[p.rev, ...p.past].map((v, i) => (
                <div key={i} className="project row">
                  <span>
                    {i === 0 ? "Current" : "Earlier " + i} ·{" "}
                    {v.before?.name || v.room.name}
                    <br />
                    <small>
                      {v.before?.revisionId || "Modeled room"}{" "}
                      {v.after && " → " + v.after.revisionId}
                    </small>
                  </span>
                  <button onClick={() => json("revision.json", v)}>
                    Export
                  </button>
                </div>
              ))}
              <a href={"/workspace/" + p.id + "/history"}>Open history →</a>
            </details>
          ))}
        </section>
        <section className="block">
          <h2>Saved venue profiles</h2>
          <p>
            Save a profile separately for reuse on this device. Forgetting a
            profile leaves copies in project history intact.
          </p>
          <ProfileInput
            label="Save a local profile"
            choose={(p) => {
              if (
                confirm("Store " + p.name + " in venue memory on this device?")
              )
                void change(() => memory.remember(p, true));
            }}
          />
          {profiles.map((p) => (
            <div className="stack" key={p.revisionId}>
              <Capture p={p} />
              <div className="wrap">
                <button onClick={() => json("profile.json", p)}>Export</button>
                <button
                  onClick={() => {
                    if (confirm("Forget this venue profile?"))
                      void change(() => memory.forget(p.revisionId));
                  }}
                >
                  Forget
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
      <aside className="block">
        <Database />
        <h2>Local storage</h2>
        <strong>
          {size === undefined
            ? "Unknown"
            : (size / 1048576).toFixed(1) + " MiB"}
        </strong>
        <small>Estimated site usage, including offline assets.</small>
        <p>
          {list.length} projects · {profiles.length} saved profiles
        </p>
        <a href="/workspace">Manage projects →</a>
        {!venues && (
          <>
            <button
              onClick={() =>
                json("configurations.json", { projects: list, profiles })
              }
            >
              Export configurations
            </button>
            <small>
              Includes revision history. Download original documents
              individually from the workspace.
            </small>
            <button
              className="warning"
              disabled={!list.length && !profiles.length}
              onClick={() => {
                if (
                  confirm(
                    "Permanently erase all projects, originals, revisions and saved profiles in this browser?",
                  )
                )
                  void change(async () => {
                    await remove();
                    await memory.forget();
                  });
              }}
            >
              Erase projects and profiles
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
function Docs() {
  return (
    <main className="shell narrow">
      <h1>Documentation</h1>
      {[
        [
          "measure",
          "01 / Measure",
          "Set the room dimensions, choose a seat and adjust the projected letter height. Export the profile to reuse the modeled position.",
          "/lab",
        ],
        [
          "understand",
          "02 / Understand",
          "Open a PPTX, PDF or image. Select Source to locate extracted text. The split view illustrates projection. Use 3D for the modeled perspective. Use local OCR to estimate text on scanned pages. Review the recognized words.",
          "/workspace/new",
        ],
        [
          "optimize",
          "03 / Optimize",
          "Choose a project and open Optimize. Set a target in the inspector and compare changes in seating or screen size. Undo reverses a model change.",
          "/workspace",
        ],
        [
          "verify",
          "04 / Verify",
          "Project the AR1 target and capture the baseline in Android. Keep the session open and repeat after one change. Import both profiles in Verify and check the controls before comparing.",
          "/calibrate",
        ],
        [
          "accessibility",
          "Keyboard & accessibility",
          "Use Tab to navigate, arrow keys for slides, F to fit and Ctrl or Cmd + K for commands. In the lab, use the data table or seat selector as an alternative to 3D.",
          "/lab",
        ],
        [
          "privacy",
          "Privacy",
          "Files stay in site storage until deleted or cleared by the browser. Keep a copy of your original and export important results.",
          "/settings",
        ],
      ].map(([id, title, body, href]) => (
        <section key={id} id={id} className="block">
          <h2>{title}</h2>
          <p>{body}</p>
          <a href={href}>Open →</a>
        </section>
      ))}
    </main>
  );
}
export default function Info() {
  const path = location.pathname;
  if (path === "/docs") return <Docs />;
  return (
    <main className="shell info">
      <h1>Research &amp; Settings</h1>
      <nav className="wrap modes">
        {[
          ["/research", "Research Experiments"],
          ["/venues", "Venue Memory Lineage"],
          ["/settings", "Privacy & Local Storage"],
        ].map(([url, title]) => (
          <a
            className="btn"
            key={url}
            aria-current={path === url ? "page" : undefined}
            href={url}
          >
            {title}
          </a>
        ))}
      </nav>
      {path === "/research" ? (
        <Research />
      ) : (
        <Local venues={path === "/venues"} />
      )}
    </main>
  );
}
