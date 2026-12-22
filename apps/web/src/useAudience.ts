import { useState, useEffect, useRef } from "react";
import type { Job, Outcome } from "./pipeline";
type State = {
  result?: Outcome;
  error?: string;
  cached?: boolean;
  hits: number;
  misses: number;
  bytes: number;
  elapsed?: number;
};
export function useAudience(job: Job, enabled: boolean) {
  const [state, show] = useState<State>({ hits: 0, misses: 0, bytes: 0 }),
    [retry, reset] = useState(0);
  const cancel = useRef<() => void>(() => {});
  const cache = useRef(new Map<string, { result: Outcome; size: number }>());
  const prior = useRef<Job | null>(null);
  useEffect(() => {
    if (!enabled) return;
    prior.current = job;
    const started = performance.now();
    const key = JSON.stringify(job);
    const hit = cache.current.get(key);
    if (hit) {
      show((s) => ({
        ...s,
        hits: s.hits + 1,
        cached: true,
        result: hit.result,
        error: undefined,
        elapsed: performance.now() - started,
      }));
      return;
    }
    show((s) => ({
      ...s,
      result: undefined,
      error: undefined,
      cached: false,
      misses: s.misses + 1,
    }));
    const worker = new Worker(
      new URL("./pipeline.worker.ts", import.meta.url),
      { type: "module" },
    );
    const timer = setTimeout(
      () => fail("Analysis timed out. Reduce the occupied area."),
      30000,
    );
    function close() {
      worker.terminate();
      clearTimeout(timer);
    }
    function fail(error: string) {
      close();
      show((s) => ({ ...s, error }));
    }
    cancel.current = () => fail("Analysis canceled.");
    worker.onerror = () =>
      fail("Analysis unavailable. Retry with a smaller presentation.");
    worker.onmessage = ({
      data,
    }: {
      data: { result?: Outcome; error?: string };
    }) => {
      close();
      if (!data.result) return fail(data.error || "Analysis failed.");
      const size = (key.length + JSON.stringify(data.result).length) * 2;
      let bytes = [...cache.current.values()].reduce((n, v) => n + v.size, 0);
      if (size <= 8e6) {
        while (bytes + size > 8e6 || cache.current.size >= 6) {
          const oldest = cache.current.keys().next().value!;
          bytes -= cache.current.get(oldest)!.size;
          cache.current.delete(oldest);
        }
        cache.current.set(key, { result: data.result, size });
        bytes += size;
      }
      show((s) => ({
        ...s,
        result: data.result,
        elapsed: performance.now() - started,
        bytes,
      }));
    };
    worker.postMessage(job);
    return close;
  }, [job, retry, enabled]);
  return {
    ...state,
    result: enabled && prior.current === job ? state.result : undefined,
    cancel: () => cancel.current(),
    retry: () => reset((n) => n + 1),
  };
}
