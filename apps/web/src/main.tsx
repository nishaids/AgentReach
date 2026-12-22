import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import { Header } from "./ui";
import { Home } from "./Home";
import { Lab } from "./Room";
import "./style.css";
const Info = lazy(() => import("./Info"));
const Pattern = lazy(() => import("./Pattern"));
const Studio = lazy(() => import("./Studio"));
const Library = lazy(() =>
  import("./Library").then((m) => ({ default: m.Library })),
);
const Transfer = lazy(() =>
  import("./Library").then((m) => ({ default: m.Transfer })),
);
const path = location.pathname;
document.documentElement.dataset.theme =
  localStorage.getItem("theme") || "dark";
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => window.dispatchEvent(new Event("offline-install-failed")));
createRoot(document.getElementById("root")!).render(
  <>
    {(!path.startsWith("/workspace/") || path === "/workspace/new") && (
      <Header />
    )}
    <Suspense fallback={<p>Loading…</p>}>
      {path === "/" ? (
        <Home />
      ) : path === "/lab" ? (
        <Lab />
      ) : path === "/calibrate" ? (
        <Pattern />
      ) : path === "/transfer" ? (
        <Transfer />
      ) : path === "/workspace" || path === "/workspace/new" ? (
        <Library />
      ) : path.startsWith("/workspace/") ? (
        <Studio />
      ) : ["/research", "/settings", "/venues", "/docs"].includes(path) ? (
        <Info />
      ) : (
        <p>Route unavailable</p>
      )}
    </Suspense>
  </>,
);
