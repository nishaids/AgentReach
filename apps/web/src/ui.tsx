import { ChevronRight, Sun, Moon, Menu, X } from "lucide-react";
import { useState } from "react";
export function save(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function json(name: string, data: unknown) {
  save(
    name,
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
}
export function Demo() {
  return (
    <small className="warning">
      Demo configuration — not a measured venue.
    </small>
  );
}
export function Brand() {
  return (
    <a className="brand" href="/">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M4 5L20 12L4 19V5Z" />
        <circle cx="4" cy="12" r="2" fill="currentColor" />
        <path d="M8 9L17 12M8 15L17 12" strokeDasharray="2 2" />
      </svg>
      AgentReach
    </a>
  );
}
export function Theme() {
  const [light, toggle] = useState(
    document.documentElement.dataset.theme === "light",
  );
  return (
    <button
      aria-label="Switch theme"
      title="Switch theme"
      className="bare"
      onClick={() => {
        const next = light ? "dark" : "light";
        document.documentElement.dataset.theme = next;
        toggle(!light);
        localStorage.setItem("theme", next);
      }}
    >
      {light ? <Moon /> : <Sun />}
    </button>
  );
}
export function Header() {
  const [open, set] = useState(false);
  return (
    <header>
      <div className="row shell">
        <Brand />
        <nav className={open ? "open" : ""} onClick={() => set(false)}>
          <a href="/#product">Product</a>
          <a href="/lab">Interactive Lab</a>
          <a href="/#process">How It Works</a>
          <a href="/research">Research</a>
          <a href="/docs">Documentation</a>
        </nav>
        <div className="row">
          <Theme />
          <a className="btn workspace" href="/workspace">
            Open Workspace <ChevronRight />
          </a>
          <button
            className="menu"
            aria-label="Navigation"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
