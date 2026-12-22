import { useState, useEffect, useRef, useMemo } from "react";
import {
  Undo2,
  Redo2,
  Command,
  Download,
  Layers,
  Users,
  Box,
  Scan,
  SlidersHorizontal,
  ClipboardCheck,
  FileChartColumn,
  History,
  Plus,
  Minus,
} from "lucide-react";
import { Audience, useDeckAnalysis } from "./AudiencePanel";
import { OCR } from "./OCR";
import { previewChanges } from "./presentation";
import audience from "./assets/audience.png";
import { Grip } from "./Chart";
import { Brand, Demo, Theme, save } from "./ui";
import { type Project, type DocumentData, load, update } from "./store";
import { Controls, Instrument, Field } from "./Room";
import { seatName, selected } from "./geometry";
import { analyze } from "./analysis";
import { Measures, Optimize, Report, type Edit } from "./Decisions";
const links = [
  ["Slides", Layers],
  ["Room", Box],
  ["Audience", Users],
  ["Measurements", Scan],
  ["Optimize", SlidersHorizontal],
  ["Verify", ClipboardCheck],
  ["Report", FileChartColumn],
  ["History", History],
] as const;
const [, , id, route = "slides"] = location.pathname.split("/");
const base = "/workspace/" + id + "/";
export default function Studio() {
  const [data, set] = useState<[Project, DocumentData]>(),
    [error, warn] = useState("");
  useEffect(() => {
    load(id)
      .then(set)
      .catch(() =>
        warn(
          "Project unavailable. Check local storage or import the original again.",
        ),
      );
  }, []);
  return data ? (
    <Desk initial={data[0]} doc={data[1]} />
  ) : (
    <main className="shell">
      {error || "Loading project…"} <a href="/workspace">Projects</a>
    </main>
  );
}
function Desk({ initial, doc }: { initial: Project; doc: DocumentData }) {
  const [p, set] = useState(initial),
    [status, notify] = useState("Saved locally"),
    [index, go] = useState(() =>
      Math.min(doc.pages.length - 1, Number(sessionStorage.getItem(id)) || 0),
    ),
    [active, focus] = useState(0);
  const [tab, open] = useState(route === "compare" ? "slides" : route),
    [mode, view] = useState("Split"),
    [zoom, scale] = useState(1),
    [split, reveal] = useState(50),
    [search, filter] = useState("");
  const [width, size] = useState(Number(localStorage.getItem("tray")) || 216);
  const dlg = useRef<HTMLDialogElement>(null),
    queue = useRef(Promise.resolve()),
    current = useRef(initial);
  const v = p.rev,
    r = v.room;
  const source = useMemo(
    () =>
      doc.pages.map((p, i) =>
        v.ocr?.[i]
          ? { ...p, blocks: v.ocr[i] }
          : // Preserve previously saved demonstration revisions.
            v.revised && i === 2 && initial.isDemo
            ? doc.pages[8]
            : p,
      ),
    [doc, v.ocr, v.revised, initial.isDemo],
  );
  const [revised, display] = useState<{
    source: typeof source;
    changes: typeof v.changes;
    pages: typeof source;
  }>();
  const [previewError, problem] = useState("");
  const changed = !!v.changes && Object.keys(v.changes).length > 0;
  useEffect(() => {
    let alive = true;
    problem("");
    if (changed)
      void previewChanges(source, v.changes!)
        .then((pages) => {
          if (alive) display({ source, changes: v.changes, pages });
        })
        .catch(() => {
          if (alive)
            problem(
              "Cannot render this revision. Undo to restore the previous version.",
            );
        });
    return () => {
      alive = false;
    };
  }, [source, v.changes, changed]);
  const rendered = revised?.source === source && revised?.changes === v.changes;
  const pages = changed && rendered ? revised!.pages : source;
  const pending = changed && !rendered;
  const analysis = useDeckAnalysis(v, pages, !pending);
  const page = pages[index];
  const runs = useMemo(() => analyze(page, r, v.before), [page, r, v.before]),
    b = runs[active] ?? runs[0];
  const issues = useMemo(
    () =>
      pages.map(
        (x) => analyze(x, r, v.before).filter((y) => y.small || y.low).length,
      ),
    [pages, r, v.before],
  );
  function commit(change: Partial<Project>) {
    const n = {
      ...current.current,
      ...change,
      updated: new Date().toISOString(),
      version: current.current.version + 1,
    };
    current.current = n;
    set(n);
    notify("Saving…");
    queue.current = queue.current
      .then(() => update(n))
      .then(() => {
        if (n === current.current) notify("Saved locally");
      })
      .catch(() =>
        notify(
          "Unsaved · storage full or changed in another tab. Export report before leaving.",
        ),
      );
  }
  const edit: Edit = (change) => {
    const t = current.current;
    commit({
      rev: { ...t.rev, ...change },
      past: [t.rev, ...t.past].slice(0, 40),
      future: [],
    });
  };
  function undo(redo = false) {
    const t = current.current;
    if (redo && t.future.length)
      commit({
        rev: t.future[0],
        past: [t.rev, ...t.past],
        future: t.future.slice(1),
      });
    else if (!redo && t.past.length)
      commit({
        rev: t.past[0],
        past: t.past.slice(1),
        future: [t.rev, ...t.future],
      });
  }
  function select(i: number) {
    if (i >= 0 && i < pages.length) {
      go(i);
      focus(0);
      sessionStorage.setItem(id, String(i));
    }
  }
  function navigate(t: string, push = true) {
    open(t);
    dlg.current?.close();
    if (push) history.pushState(null, "", base + t);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.matches("input,select,textarea") ||
        dlg.current?.open
      )
        return;
      const cmd = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if ((cmd && k === "k") || k === "?") {
        e.preventDefault();
        dlg.current?.showModal();
      } else if (cmd && k === "o") {
        e.preventDefault();
        location.assign("/workspace/new");
      } else if (cmd && k === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      } else if (k === "arrowright") select(index + 1);
      else if (k === "arrowleft") select(index - 1);
      else if (k === "f" && !cmd) scale(1);
    };
    function pop() {
      navigate(location.pathname.split("/")[3] || "slides", false);
    }
    window.addEventListener("keydown", key);
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("popstate", pop);
    };
  });
  const nav = links.map(([name, Icon]) => (
    <a
      aria-label={name}
      title={name}
      key={name}
      href={base + name.toLowerCase()}
      aria-current={name.toLowerCase() === tab ? "page" : undefined}
      onClick={(e) => {
        e.preventDefault();
        navigate(name.toLowerCase());
      }}
    >
      <Icon />
      <span>{name}</span>
    </a>
  ));
  return (
    <main className={"desk " + tab}>
      <div className="top row noprint">
        <div className="row">
          <Brand /> / <a href="/workspace">Projects</a> /{" "}
          <input
            aria-label="Project name"
            maxLength={80}
            value={p.name}
            onChange={(e) => commit({ name: e.target.value })}
          />
        </div>
        <div className="row">
          <small role="status">{status}</small>
          <button title="Undo" disabled={!p.past.length} onClick={() => undo()}>
            <Undo2 />
          </button>
          <button
            title="Redo"
            disabled={!p.future.length}
            onClick={() => undo(true)}
          >
            <Redo2 />
          </button>
          <button title="Commands" onClick={() => dlg.current?.showModal()}>
            <Command />
            <span> K</span>
          </button>
          <button
            title="Download original"
            onClick={() => save(doc.file.name, doc.file)}
          >
            <Download />
          </button>
          <Theme />
          <button
            className="primary"
            onClick={() =>
              tab === "report" ? window.print() : navigate("report")
            }
          >
            {tab === "report" ? "Print" : "Export"}
          </button>
        </div>
      </div>
      <dialog ref={dlg}>
        <div className="row">
          <h3>Commands</h3>
          <button onClick={() => dlg.current?.close()}>Close</button>
        </div>
        <div className="stack">{nav}</div>
        <p>
          ← → Slides · F Fit · ? Help · Esc Close · Ctrl / Cmd with K Commands,
          O Import, Z Undo, Shift Z Redo
        </p>
      </dialog>
      <div
        className="work"
        style={{
          gridTemplateColumns:
            "56px " +
            (tab === "slides" ? width + "px " : "") +
            "minmax(0,1fr) " +
            (["report", "optimize", "audience"].includes(tab) ? "" : "304px"),
        }}
      >
        <nav className="rail noprint" aria-label="Project">
          {nav}
        </nav>
        {tab === "slides" && (
          <div className="tray noprint">
            <div className="row">
              <b>Slides</b>
              <small>{pages.length}</small>
            </div>
            <input
              placeholder="Find text"
              aria-label="Find slide text"
              type="search"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            {pages.map((x, i) =>
              !search ||
              x.blocks.some((b) =>
                b.text.toLowerCase().includes(search.toLowerCase()),
              ) ? (
                <button
                  key={i}
                  aria-label={"Slide " + (i + 1)}
                  title={issues[i] + " issues"}
                  aria-pressed={index === i}
                  onClick={() => select(i)}
                >
                  <img src={x.image} alt="" loading="lazy" />
                  <small className="row">
                    Slide {i + 1}
                    <span className="warning" aria-hidden="true">
                      {issues[i] > 0
                        ? "△ " + issues[i]
                        : x.blocks.length
                          ? ""
                          : "OCR needed"}
                    </span>
                  </small>
                </button>
              ) : null,
            )}
            <label>
              Tray width
              <input
                type="range"
                min={132}
                max={240}
                value={width}
                onChange={(e) => {
                  size(+e.target.value);
                  localStorage.setItem("tray", e.target.value);
                }}
              />
            </label>
          </div>
        )}
        <div className="canvasArea">
          {pending ? (
            <p role="status">{previewError || "Rendering revision…"}</p>
          ) : tab === "audience" ? (
            <Audience
              isCurrent={() => current.current.rev === v}
              state={analysis}
              project={p}
              edit={edit}
              source={source}
              pages={pages}
              index={index}
              select={select}
              file={doc.file}
            />
          ) : tab === "slides" ? (
            <>
              <div className="row toolbar">
                <div className="wrap modes">
                  {["Source", "Audience", "Split", "3D"].map((m) => (
                    <button
                      key={m}
                      aria-pressed={mode === m}
                      onClick={() => view(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {mode !== "3D" && (
                  <div className="wrap modes">
                    <button
                      title="Zoom out"
                      disabled={zoom <= 0.5}
                      onClick={() => scale(zoom - 0.25)}
                    >
                      <Minus />
                    </button>
                    <button onClick={() => scale(1)}>
                      {zoom * 100}% · Fit
                    </button>
                    <button
                      title="Zoom in"
                      disabled={zoom >= 3}
                      onClick={() => scale(zoom + 0.25)}
                    >
                      <Plus />
                    </button>
                  </div>
                )}
              </div>
              {mode === "3D" ? (
                <Instrument
                  image={page.image}
                  r={r}
                  set={(room) => edit({ room })}
                />
              ) : (
                <>
                  {mode === "Split" && (
                    <div className="row viewLabels">
                      <span>Source</span>
                      <span>Audience · Illustration</span>
                    </div>
                  )}
                  <div className="viewport">
                    <div
                      className="slide"
                      style={{
                        width: zoom * 100 + "%",
                        aspectRatio:
                          mode === "Source" ? page.width / page.height : "16/9",
                      }}
                    >
                      <img
                        alt={"Slide " + (index + 1) + " rendering"}
                        src={page.image}
                      />
                      {mode !== "Source" && (
                        <div
                          className="sim"
                          style={{
                            clipPath:
                              "inset(0 0 0 " +
                              (mode === "Split" ? split : 0) +
                              "%)",
                          }}
                        >
                          <img
                            src={audience}
                            alt="Illustrative audience view"
                          />
                          <img src={page.image} className="projected" alt="" />
                        </div>
                      )}
                      {mode === "Source" && b && (
                        <div
                          className="selection"
                          style={{
                            left: (b.x / page.width) * 100 + "%",
                            top: (b.y / page.height) * 100 + "%",
                            width: (b.w / page.width) * 100 + "%",
                            height: (b.h / page.height) * 100 + "%",
                          }}
                        />
                      )}
                      {mode === "Split" && (
                        <Grip value={split} change={reveal} />
                      )}
                    </div>
                  </div>
                  {mode !== "Source" && (
                    <small>
                      Illustrative projection · Use 3D to inspect the modeled
                      perspective.
                    </small>
                  )}
                </>
              )}
            </>
          ) : tab === "room" ? (
            <>
              <h2>Modeled room</h2>
              <Demo />
              <Instrument
                r={r}
                set={(room) => edit({ room })}
                image={page.image}
              />
              {v.before && (
                <p>Slide analysis uses the imported profile until detached.</p>
              )}
            </>
          ) : tab === "report" ? (
            <Report
              project={p}
              pages={pages}
              coverage={analysis.result?.coverage}
            />
          ) : tab === "optimize" ? (
            <Optimize v={v} edit={edit} page={page} />
          ) : tab === "history" ? (
            <>
              <h2>Revision history</h2>
              <p>
                Recent configurations, newest first. Restore any of the last 40
                steps.
              </p>
              {p.past.map((x, i) => (
                <button
                  key={i}
                  onClick={() =>
                    edit({
                      ...x,
                      before: x.before,
                      after: x.after,
                      occupied: x.occupied,
                      changes: x.changes,
                      locked: x.locked,
                      ocr: x.ocr,
                    })
                  }
                >
                  Restore {i + 1} · {x.before?.name || x.room.name} ·{" "}
                  {seatName(x.room)} · {x.intervention}
                </button>
              ))}
            </>
          ) : (
            <Measures v={v} edit={edit} verify={tab === "verify"} />
          )}
        </div>
        {!["report", "optimize", "audience"].includes(tab) && (
          <aside className="inspector noprint">
            {tab === "room" ? (
              <Controls r={r} set={(room) => edit({ room })} />
            ) : (
              <>
                <div className="row">
                  <h2>Inspector</h2>
                  <small>Slide {index + 1}</small>
                </div>
                {!v.before || v.before.isDemo ? (
                  <Demo />
                ) : (
                  <small>{v.before.name} · imported position</small>
                )}
                <Field
                  label="Target"
                  value={r.target}
                  min={1}
                  max={120}
                  change={(target) => edit({ room: { ...r, target } })}
                  unit="arcmin"
                />
                <button
                  className="primary"
                  onClick={() => navigate("audience")}
                >
                  <Users />
                  Analyze audience
                </button>
                {page.scene && (
                  <small className="warning">
                    Approximate PowerPoint preview ·{" "}
                    {page.scene.items.filter((s) => !s.editable).length} objects
                    for manual review. Check master and theme in PowerPoint.
                  </small>
                )}
                {!b && !page.scene && (
                  <OCR
                    key={index}
                    page={page}
                    save={(blocks) => {
                      if (current.current.rev === v)
                        edit({ ocr: { ...v.ocr, [index]: blocks } });
                    }}
                  />
                )}
                {b?.ocrConfidence !== undefined && (
                  <>
                    <small>
                      OCR confidence {b.ocrConfidence.toFixed(0)}% · estimated
                      line boxes
                    </small>
                    <button
                      onClick={() => {
                        const ocr = { ...v.ocr };
                        delete ocr[index];
                        edit({ ocr });
                      }}
                    >
                      Remove OCR
                    </button>
                  </>
                )}
                {b ? (
                  <>
                    <small>Text runs · smallest angle first</small>
                    <select
                      aria-label="Inspect text"
                      value={runs.indexOf(b)}
                      onChange={(e) => focus(+e.target.value)}
                    >
                      {runs.map((a, i) => (
                        <option key={a.id} value={i}>
                          {a.small || a.low ? "⚠ " : ""}
                          {a.text}
                        </option>
                      ))}
                    </select>
                    <div className="quote">{b.text}</div>
                    <small>
                      {b.font} ·{" "}
                      {b.ocrConfidence === undefined
                        ? (b.em ?? b.h).toFixed(1) + " pt"
                        : "line box"}{" "}
                      · estimated {b.mm.toFixed(1)} mm cap
                    </small>
                    <small className="tag">Calculated geometry</small>
                    <strong>{b.angle.toFixed(2)} arcmin</strong>
                    <span className={b.small ? "warning" : ""}>
                      {b.small
                        ? "Below design target"
                        : "Meets geometric target"}
                    </span>
                    <small>
                      Run distance {b.distance.toFixed(2)} m ·{" "}
                      {b.oblique.toFixed(1)}° off normal · assumed 0.70 em ·
                      vertical glyph model
                    </small>
                    <span className={b.low ? "warning" : ""}>
                      Local range {b.contrast?.toFixed(2) ?? "?"}∶1{" "}
                      {b.low ? "· Check contrast" : ""}
                    </span>
                  </>
                ) : (
                  <p>
                    No supported text runs on this page. Inspect the source
                    manually.
                  </p>
                )}
                <small>
                  Page range {page.contrast?.toFixed(2) ?? "?"}∶1 · rendered
                  sRGB extrema. Includes background marks.
                </small>
                {v.before?.capture ? (
                  <small>
                    AR1 camera patches · contrast{" "}
                    {v.before.capture.contrast.toFixed(3)} · detail{" "}
                    {v.before.capture.detail.toFixed(3)}. Source target
                    modulation 1. Captured values include camera processing.
                  </small>
                ) : (
                  <button onClick={() => navigate("measurements")}>
                    Import measurement
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() => navigate("optimize")}
                >
                  Compare strategies
                </button>
                <small>Recognition unknown · no validated model</small>
              </>
            )}
          </aside>
        )}
      </div>
      <div className="bottom wrap noprint">
        <span>
          Page {index + 1} of {pages.length}
        </span>
        <span>
          {tab === "audience"
            ? r.name + " · " + analysis.job.seats.length + " occupied"
            : v.before
              ? v.before.name + " · " + v.before.distanceM + " m to plane"
              : r.name +
                " · " +
                seatName(r) +
                " · " +
                selected(r).distance.toFixed(2) +
                " m"}
        </span>
        <span>
          {tab !== "audience" && v.before?.capture
            ? "Controlled measurement"
            : "Geometry only"}{" "}
          · Local
        </span>
      </div>
    </main>
  );
}
