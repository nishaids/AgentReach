import { Profile } from "../../../packages/contracts/profile";
import QRCode from "qrcode";
import jsQR from "jsqr";
// Portable data only, no links, secrets or automatic network pairing.
export async function makeQr(profile: Profile) {
  const payload = JSON.stringify(Profile.parse(profile));
  if (new TextEncoder().encode(payload).length > 2000)
    throw RangeError("Use JSON for a large profile");
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    scale: 6,
    margin: 4,
  });
}
export function readQr(rgba: Uint8ClampedArray, width: number, height: number) {
  if (
    ![width, height].every((v) => Number.isInteger(v) && v > 0) ||
    width * height > 8_000_000 ||
    rgba.length !== 4 * width * height
  )
    throw RangeError("Invalid scan");
  const decoded = jsQR(rgba, width, height);
  if (!decoded) throw Error("No readable QR");
  return Profile.parse(JSON.parse(decoded.data));
}
