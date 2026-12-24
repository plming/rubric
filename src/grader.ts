import { modelId, modelOptions } from './model-files.ts'
import type { Prompt } from './prompt.ts'

export type GradingRequest =
  | { kind: 'text'; examples: Prompt['examples']; question: string }
  | { kind: 'drawing'; image: ImageData; promptVectors: Float32Array; question: string }

export type WorkerRequest = { type: 'load' } | { type: 'grade'; request: GradingRequest }
export type WorkerReply =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'graded'; isCorrect: boolean }
  | { type: 'error'; message: string }

export type Grader = {
  grade(request: GradingRequest): Promise<boolean>
}

export class GraderStoppedError extends Error {}

export async function isModelCached(): Promise<boolean> {
  // 모델을 받은 적이 없는 기기에서는 라이브러리를 내려받지 않는다.
  if (!await caches.has('transformers-cache')) return false
  const { ModelRegistry } = await import('@huggingface/transformers')
  return ModelRegistry.is_cached(modelId, modelOptions)
}

export async function loadGrader(signal: AbortSignal, progress: (percent: number) => void): Promise<Grader> {
  const worker = new Worker(new URL('./grader.worker.ts', import.meta.url), { type: 'module' })

  function ask(request: WorkerRequest) {
    return new Promise<WorkerReply>((resolve, reject) => {
      const listeners = new AbortController()
      function finish(settle: () => void) {
        listeners.abort()
        settle()
      }
      function stop(error: unknown) {
        worker.terminate()
        finish(() => reject(error))
      }
      worker.addEventListener('message', ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'progress') progress(data.percent)
        else if (data.type === 'error') stop(new GraderStoppedError(data.message))
        else finish(() => resolve(data))
      }, { signal: listeners.signal })
      worker.addEventListener('error', event => stop(new GraderStoppedError(event.message)), { signal: listeners.signal })
      if (request.type === 'load') signal.addEventListener('abort', () => stop(signal.reason), { signal: listeners.signal })
      worker.postMessage(request)
    })
  }

  await ask({ type: 'load' })
  return {
    async grade(request) {
      const reply = await ask({ type: 'grade', request })
      return reply.type === 'graded' && reply.isCorrect
    },
  }
}
