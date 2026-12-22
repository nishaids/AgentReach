import { processJob, type Job } from "./pipeline";
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    self.postMessage({ result: processJob(data) });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : "Analysis failed.",
    });
  }
};
