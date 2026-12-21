import { useRef, useState } from "react";
import { save, json } from "./ui";
const markers = [
  [80, 80],
  [1520, 80],
  [1520, 820],
  [80, 820],
];
const patches = [
  [300, 300, 200, 200],
  [550, 300, 200, 200],
  [800, 300, 256, 200],
];
export default function Pattern() {
  const svg = useRef<SVGSVGElement>(null);
  const [session] = useState(() =>
    crypto.randomUUID().slice(0, 8).toUpperCase(),
  );
  function source() {
    return new Blob([new XMLSerializer().serializeToString(svg.current!)], {
      type: "image/svg+xml",
    });
  }
  async function png() {
    const im = new Image();
    im.src = URL.createObjectURL(source());
    await im.decode();
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 900;
    c.getContext("2d")!.drawImage(im, 0, 0);
    URL.revokeObjectURL(im.src);
    c.toBlob((b) => b && save(session + ".png", b));
  }
  return (
    <main className="shell pattern">
      <h1>Calibrate a display</h1>
      <p>
        Fit the entire target on the screen. On Android enter the active image
        width and distance to the screen plane. Include all four corner squares.
        Keep this session open for repeat captures.
      </p>
      <div className="wrap patternBar">
        <b>AR1 · v1 / {session}</b>
        <button
          className="primary"
          onClick={() => svg.current?.parentElement?.requestFullscreen?.()}
        >
          Fullscreen
        </button>
        <button onClick={() => save(session + ".svg", source())}>SVG</button>
        <button onClick={png}>PNG</button>
        <button onClick={() => print()}>Print / PDF</button>
        <button
          onClick={() =>
            json(session + ".json", {
              schemaVersion: 1,
              pattern: "AR1",
              session,
              width: 1600,
              height: 900,
              markerCenters: markers,
              markerSize: 80,
              patchesXYWH: patches,
              barWidth: 8,
              svg: new XMLSerializer().serializeToString(svg.current!),
            })
          }
        >
          Manifest
        </button>
        <a href="/transfer">Connect Android device →</a>
      </div>
      <div className="target">
        <svg
          ref={svg}
          role="img"
          aria-label="AR1 measurement pattern"
          xmlns="http://www.w3.org/2000/svg"
          width="1600"
          height="900"
          viewBox="0 0 1600 900"
          fontFamily="sans-serif"
          fill="black"
        >
          <rect width="1600" height="900" fill="white" />
          {markers.map(([x, y]) => (
            <rect
              key={x + "," + y}
              data-marker=""
              x={x - 40}
              y={y - 40}
              width="80"
              height="80"
            />
          ))}
          <text x="300" y="105" fontSize="38">
            AgentReach / AR1 / {session}
          </text>
          {Array.from(
            parseInt(session, 16).toString(2).padStart(32, "0"),
            (b, i) => (
              <rect
                key={i}
                x={960 + i * 10}
                y="70"
                width="10"
                height="48"
                fill={b === "1" ? "black" : "white"}
              />
            ),
          )}
          {Array.from({ length: 16 }, (_, i) => (
            <rect
              key={i}
              x={300 + i * 64}
              y="170"
              width="64"
              height="64"
              fill={"hsl(0,0%," + (i * 100) / 15 + "%)"}
            />
          ))}
          <rect x="300" y="300" width="200" height="200" />
          <rect x="550" y="300" width="200" height="200" fill="white" />
          {Array.from({ length: 16 }, (_, i) => (
            <rect key={i} x={800 + 16 * i} y="300" width="8" height="200" />
          ))}
          <path d="M1120 300h100l18 200h-118Z" />
          {[2, 4, 8, 16].map((w, j) => (
            <g key={w}>
              {Array.from({ length: Math.floor(80 / w) }, (_, i) => (
                <rect
                  key={i}
                  x={300 + j * 256}
                  y={566 + 2 * w * i}
                  width="192"
                  height={w}
                />
              ))}
            </g>
          ))}
          {[12, 18, 24, 36, 48].map((s, i) => (
            <text key={s} x={300 + i * 206} y="818" fontSize={s}>
              R8 5K
            </text>
          ))}
        </svg>
      </div>
    </main>
  );
}
