import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  Copy,
  Archive,
  Trash2,
  FileUp,
  Presentation,
  Scan,
  Smartphone,
  Settings2,
} from "lucide-react";
import { projects, create, load, update, remove, type Project } from "./store";
import { trace } from "@opentelemetry/api";
import { Profile } from "../../../packages/contracts/profile";
import { Demo, json } from "./ui";
export function ProfileInput({
  choose,
  label = "Import profile",
}: {
  choose: (p: Profile) => void;
  label?: string;
}) {
  const [error, set] = useState("");
  return (
    <div>
      <label className="file">
        {label}
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (!f) return;
            try {
              if (f.size > 32768) throw Error();
              const p = Profile.parse(JSON.parse(await f.text()));
              choose(p);
              set("");
            } catch {
              set(
                "Invalid v1 profile. Current data is unchanged. Export a fresh JSON from Android.",
              );
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Capture({ p }: { p: Profile }) {
  return (
    <div className="stack">
      <b>{p.name}</b>
      {p.isDemo && <Demo />}
      <small>
        {p.createdAt} · {p.revisionId}
      </small>
      <span>
        {p.screenWidthM} m wide · {p.distanceM} m to plane · {p.offsetM} m
        offset
      </span>
      {Date.now() - Date.parse(p.createdAt) > 30 * 86400000 && (
        <small className="warning">
          Older than 30 days. Check the room again.
        </small>
      )}
      {p.capture ? (
        <>
          <strong>
            Contrast {p.capture.contrast.toFixed(3)} · Detail{" "}
            {p.capture.detail.toFixed(3)}
          </strong>
          <small>
            {p.capture.pattern} / {p.capture.session} · {p.capture.device} ·
            Valid with limitations. {p.capture.notes}
          </small>
        </>
      ) : (
        <small>Geometry only · no camera data</small>
      )}
    </div>
  );
}
export function Transfer() {
  const [p, set] = useState<Profile>();
  return (
    <main className="shell narrow">
      <h1>Connect Android device</h1>
      <p>
        Project the <a href="/calibrate">reference pattern</a>, capture it in
        AgentReach for Android and share the JSON file to this device. Inspect
        the file below, or open a project and use Measurements to save it there.
      </p>
      <ProfileInput choose={set} />
      {p && (
        <>
          <Capture p={p} />
          <button onClick={() => json("room.json", p)}>Export profile</button>
        </>
      )}
      <p>
        <a href="/workspace">Choose a project →</a>
      </p>
    </main>
  );
}
function OfflineStatus() {
  const [message, setMessage] = useState(
    "Preparing offline files. Stay connected until ready.",
  );
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
      setMessage(
        "Offline installation requires the built app on HTTPS or localhost.",
      );
      return;
    }
    const sw = navigator.serviceWorker;
    const fail = () =>
      setMessage(
        "Offline setup incomplete. Check storage and reload while connected.",
      );
    const timer = setTimeout(fail, 30000);
    let current: ServiceWorker | null = null;
    function check() {
      if (current !== sw.controller) {
        current?.removeEventListener("statechange", check);
        current = sw.controller;
        current?.addEventListener("statechange", check);
      }
      if (current?.state === "activated") {
        clearTimeout(timer);
        setMessage("Ready for offline use on this device.");
      }
    }
    sw.addEventListener("controllerchange", check);
    window.addEventListener("offline-install-failed", fail);
    check();
    return () => {
      clearTimeout(timer);
      current?.removeEventListener("statechange", check);
      sw.removeEventListener("controllerchange", check);
      window.removeEventListener("offline-install-failed", fail);
    };
  }, []);
  return <small role="status">{message}</small>;
}
export function Library() {
  const [list, set] = useState<Project[]>([]),
    [query, filter] = useState(""),
    [archived, toggle] = useState(false),
    [busy, status] = useState(""),
    [error, warn] = useState("");
  const refresh = () =>
    projects()
      .then(set)
      .catch(() =>
        warn("Storage unavailable. Allow site data in this browser."),
      );
  useEffect(() => {
    void refresh();
  }, []);
  async function read(file?: File) {
    warn("");
    status("Preparing document…");
    const span = trace
      .getTracer("agentreach")
      .startSpan("document.local_import");
    try {
      const { ingest } = await import("./ingest");
      const f = file ?? (await (await import("./sample")).sample());
      const pages = await ingest(f, status);
      status("Saving locally…");
      location.assign(
        "/workspace/" + (await create({ file: f, pages }, !file)),
      );
    } catch (e) {
      status("");
      warn(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : "Unable to save. Free browser storage and try again. Your original is unchanged.",
      );
    } finally {
      span.end();
    }
  }
  async function manage(p: Project, action: string) {
    try {
      if (action === "Duplicate") {
        const [, d] = await load(p.id);
        await create(d, p.isDemo, { ...p, name: p.name + " copy" });
      } else if (action === "Delete") {
        if (
          confirm(
            "Permanently delete " + p.name + " and all its local revisions?",
          )
        )
          await remove(p.id);
      } else
        await update({ ...p, archived: !p.archived, version: p.version + 1 });
      await refresh();
    } catch {
      warn("Change failed. Refresh and check storage space.");
    }
  }
  const shown = list.filter(
    (p) =>
      p.archived === archived &&
      p.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <main className="shell library">
      <h1>
        {location.pathname.endsWith("/new") ? "New analysis" : "Projects"}
      </h1>
      <p>
        Inspect a PowerPoint, PDF or image from your device. Your original stays
        in this browser.
      </p>
      <OfflineStatus />
      <div
        className="importPanel"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy && e.dataTransfer.files.length === 1)
            void read(e.dataTransfer.files[0]);
          else if (!busy) warn("Drop one presentation at a time.");
        }}
      >
        <div>
          <FileUp />
          <h3>Import my presentation</h3>
          <p>
            PPTX, PDF, PNG, JPEG or WebP · up to 25 MiB and 80 pages. Drop a
            file here or choose one.
          </p>
        </div>
        <div className="stack">
          <label className="file primary">
            Choose a file
            <input
              disabled={!!busy}
              type="file"
              accept=".pptx,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void read(f);
                e.target.value = "";
              }}
            />
          </label>
          <button disabled={!!busy} onClick={() => read()}>
            <Presentation />
            Try sample project
          </button>
        </div>
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="wrap shortcuts">
        <a href="/lab">
          <ArrowUpRight /> Explore interactive room
        </a>
        <a href="/calibrate">
          <Scan /> Calibrate a display
        </a>
        <a href="/transfer">
          <Smartphone /> Connect Android device
        </a>
        <a href="/settings">
          <Settings2 /> Privacy
        </a>
      </div>
      <div className="wrap">
        <input
          type="search"
          aria-label="Search projects"
          placeholder="Search projects"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <button aria-pressed={archived} onClick={() => toggle(!archived)}>
          Archived
        </button>
      </div>
      {!shown.length && (
        <p>No {archived ? "archived " : ""}projects here yet.</p>
      )}
      {shown.map((p) => (
        <div className="project row" key={p.id}>
          <a href={"/workspace/" + p.id}>
            {p.name}
            <br />
            <small>
              {p.isDemo ? "Sample · " : ""}
              {p.count} pages · {new Date(p.updated).toLocaleString()}
            </small>
          </a>
          <div className="wrap">
            {[Copy, Archive, Trash2].map((Icon, i) => {
              const action = [
                "Duplicate",
                p.archived ? "Restore" : "Archive",
                "Delete",
              ][i];
              return (
                <button
                  key={i}
                  title={action}
                  aria-label={action + " " + p.name}
                  onClick={() => manage(p, action)}
                >
                  <Icon />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </main>
  );
}
