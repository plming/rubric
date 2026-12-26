export type GradingRequest =
  | { kind: "text"; instruction: string; question: string }
  | {
      kind: "drawing";
      image: ImageData;
      promptVectors: Float32Array;
      question: string;
    };

export type WorkerRequest =
  { type: "load" } | { type: "grade"; request: GradingRequest };
export type WorkerReply =
  | { type: "progress"; percent: number }
  | { type: "ready" }
  | { type: "graded"; isCorrect: boolean }
  | { type: "error"; message: string };

export type Grader = {
  grade(request: GradingRequest): Promise<boolean>;
};

export class GraderStoppedError extends Error {}

export async function loadGrader(
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<Grader> {
  const worker = new Worker(new URL("./grader.worker.ts", import.meta.url), {
    type: "module",
  });

  function ask(request: WorkerRequest) {
    return new Promise<WorkerReply>((resolve, reject) => {
      const listeners = new AbortController();
      function stop(error: unknown) {
        worker.terminate();
        listeners.abort();
        reject(error);
      }
      worker.addEventListener(
        "message",
        ({ data }: MessageEvent<WorkerReply>) => {
          if (data.type === "progress") progress(data.percent);
          else if (data.type === "error")
            stop(new GraderStoppedError(data.message));
          else {
            listeners.abort();
            resolve(data);
          }
        },
        { signal: listeners.signal },
      );
      worker.addEventListener(
        "error",
        (event) => stop(new GraderStoppedError(event.message)),
        { signal: listeners.signal },
      );
      if (request.type === "load")
        signal.addEventListener("abort", () => stop(signal.reason), {
          signal: listeners.signal,
        });
      worker.postMessage(request);
    });
  }

  await ask({ type: "load" });
  return {
    async grade(request) {
      const reply = await ask({ type: "grade", request });
      return reply.type === "graded" && reply.isCorrect;
    },
  };
}
