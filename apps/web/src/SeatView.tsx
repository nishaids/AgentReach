import { useEffect, useRef, useState } from "react";
import type { Position } from "./audience";
import type { Room } from "./geometry";
// Pinhole view aimed at screen centre. Pixel distances on the image plane
// come from a fixed horizontal FOV of 65 degrees and the physical screen width.
export function SeatView({
  room,
  seat,
  image,
  label,
}: {
  room: Room;
  seat: Position;
  image: string;
  label: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([item]) =>
      resize(item.contentRect.width),
    );
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  const { x, z } = seat,
    dy = room.bottom + (room.screen * 9) / 32 - seat.eye;
  const ground = Math.hypot(x, z),
    d = Math.hypot(ground, dy);
  const projection = room.screen / (2 * Math.tan((65 * Math.PI) / 360) * d);
  const depth = room.screen / (width * d * d);
  const matrix = [
    (projection * z) / ground,
    (-projection * x * dy) / (ground * d),
    0,
    -x * depth,
    0,
    (projection * ground) / d,
    0,
    -dy * depth,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1,
  ];
  return (
    <div>
      <small>{label}</small>
      <div className="seatPerspective" ref={container}>
        {seat.blocked ? (
          <span>Obstructed</span>
        ) : (
          <img
            alt={label + " from " + seat.id}
            src={image}
            style={{ transform: "matrix3d(" + matrix.join(",") + ")" }}
          />
        )}
      </div>
    </div>
  );
}
