import { useState } from "react";
import { GripVertical } from "lucide-react";
export function Grip({
  value,
  change,
}: {
  value: number;
  change: (n: number) => void;
}) {
  return (
    <>
      <div className="curtain" style={{ left: value + "%" }}>
        <GripVertical />
      </div>
      <input
        className="reveal"
        type="range"
        aria-label="Reveal"
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
    </>
  );
}
export function Chart() {
  const [split, reveal] = useState(50);
  return (
    <div className="wipe">
      {[false, true].map((blur) => (
        <svg
          key={String(blur)}
          style={
            blur
              ? {
                  position: "absolute",
                  inset: 0,
                  clipPath: "inset(0 0 0 " + split + "%)",
                  filter: "blur(1.6px) contrast(.5)",
                }
              : {}
          }
          viewBox="0 0 560 300"
          aria-label="Example trend chart"
          role="img"
        >
          <rect width="560" height="300" fill="#edf5f3" />
          <text x="32" y="52" fontSize="23" fontWeight="600">
            Daylight in the lecture hall
          </text>
          {[0, 1, 2, 3, 4].map((n) => (
            <g key={n}>
              <path d={"M36 " + (92 + n * 38) + "H524"} stroke="#bfd1d0" />
              <text x={38 + n * 111} y="270" fontSize="12">
                {8 + 2 * n}∶00
              </text>
            </g>
          ))}
          <path
            stroke="#087e70"
            strokeWidth="4"
            fill="none"
            d="M36 218L86 206 136 139 186 151 236 83 286 102 336 94 386 146 436 154 486 211 524 220"
          />
        </svg>
      ))}
      <Grip value={split} change={reveal} />
    </div>
  );
}
