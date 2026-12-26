/** 모델이 답안(text)과 정답(answer)에서 차례로 인용한 뒤 판정하게 할 때 쓴다. start는 모델의 답이 시작되는 문장이다. */
export type Quotation = { start: string; text: string; answer: string }
export type GradingRequest =
  | { kind: 'text'; instruction: string; question: string; quotation?: Quotation }
  | { kind: 'drawing'; image: ImageData; promptVectors: Float32Array; question: string }

/** quote는 모델이 답안에서 인용한 구절이다. 인용하지 않으면 빈 글이다. */
export type GradingReply = { isCorrect: boolean; quote: string }

export type WorkerRequest = { type: 'load' } | { type: 'grade'; request: GradingRequest }
export type WorkerReply =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'graded'; result: GradingReply }
  | { type: 'error'; message: string }

export type Grader = {
  grade(request: GradingRequest): Promise<GradingReply>
}

export class GraderStoppedError extends Error {}

export async function loadGrader(signal: AbortSignal, progress: (percent: number) => void): Promise<Grader> {
  const worker = new Worker(new URL('./grader.worker.ts', import.meta.url), { type: 'module' })

  function ask(request: WorkerRequest) {
    return new Promise<WorkerReply>((resolve, reject) => {
      const listeners = new AbortController()
      function stop(error: unknown) {
        worker.terminate()
        listeners.abort()
        reject(error)
      }
      worker.addEventListener('message', ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'progress') progress(data.percent)
        else if (data.type === 'error') stop(new GraderStoppedError(data.message))
        else {
          listeners.abort()
          resolve(data)
        }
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
      if (reply.type !== 'graded') throw new Error('채점 결과를 받지 못했습니다.')
      return reply.result
    },
  }
}
