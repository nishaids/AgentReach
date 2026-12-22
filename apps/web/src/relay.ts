import { z } from "zod";
import { Profile } from "../../../packages/contracts/profile";
type Requester = (url: string, options: RequestInit) => Promise<Response>;
const key = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const grant = z.strictObject({
  path: z.string(),
  link: z.string(),
  token: z.string(),
  expiresAt: z.number().int(),
});
const geometry = z.strictObject({
  screenWidthM: z.number().min(1).max(12),
  distanceM: z.number().min(1).max(60),
  offsetM: z.number().min(-12).max(12),
  isDemo: z.boolean(),
});
const ratio = z.number().min(0).max(1);
const snapshot = z.union([
  geometry,
  geometry.extend({
    contrast: ratio,
    detail: ratio,
    quality: z.literal("valid_with_limitations"),
    isDemo: z.literal(false),
  }),
]);
export function relay(
  origin: string,
  send: Requester = (url, opts) => fetch(url, opts),
) {
  const base = new URL(origin);
  if (
    base.origin !== origin ||
    !(
      base.protocol === "https:" ||
      (base.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(base.hostname))
    )
  )
    throw Error("Use an HTTPS origin");
  async function request(
    path: string,
    secret: string,
    body?: unknown,
    op?: string,
    remove = false,
  ) {
    if (!/^[\x21-\x7e]{32,8192}$/.test(secret))
      throw Error("Invalid credential");
    const headers = new Headers({ Authorization: "Bearer " + secret });
    if (body) headers.set("Content-Type", "application/json");
    if (op) headers.set("Idempotency-Key", op);
    const res = await send(origin + path, {
      method: remove ? "DELETE" : body ? "POST" : "GET",
      headers,
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15000),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok)
      throw Error(
        res.status === 409
          ? "Revision conflict. Inspect remote version."
          : "Relay status " + res.status,
      );
    return res.status === 204 ? null : res.json();
  }
  const profile = (id: string) => "/v1/profiles/" + key.parse(id);
  return {
    async sync(
      id: string,
      p: Profile,
      baseRevision: string | null,
      operation: string,
      token: string,
      consent: boolean,
    ) {
      if (!consent) throw Error("Explicit upload consent required");
      const op = z
        .string()
        .regex(/^[A-Za-z0-9_-]{8,128}$/)
        .parse(operation);
      const ack = await request(
        profile(id),
        token,
        { profile: Profile.parse(p), baseRevision },
        op,
      );
      return z.strictObject({ revisionId: z.literal(p.revisionId) }).parse(ack);
    },
    async load(id: string, token: string) {
      return Profile.parse(await request(profile(id), token));
    },
    async share(
      id: string,
      token: string,
      ttlSeconds: number,
      includeCamera: boolean,
    ) {
      return grant.parse(
        await request(profile(id) + "/shares", token, {
          ttlSeconds,
          includeCamera,
        }),
      );
    },
    async revoke(id: string, token: string) {
      await request(
        "/share/" + key.parse(id),
        token,
        undefined,
        undefined,
        true,
      );
    },
    async guest(link: string) {
      const u = new URL(link, origin);
      if (
        u.origin !== origin ||
        u.username ||
        u.password ||
        u.search ||
        !/^\/share\/[A-Za-z0-9_-]+$/.test(u.pathname)
      )
        throw Error("Invalid guest link");
      return snapshot.parse(await request(u.pathname, u.hash.slice(1)));
    },
  };
}
