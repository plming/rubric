import type { GradingModel } from './model.ts'

const modelId = 'LFM2.5-350M-q4f32_1-MLC'

export class ModelWorkerError extends Error {}

export async function isModelCached(): Promise<boolean> {
  // Skip loading the WebLLM runtime on devices that have never cached model weights.
  if (!await caches.has('webllm/model')) return false
  const { hasModelInCache } = await import('@mlc-ai/web-llm')
  return hasModelInCache(modelId)
}

function workerTask<T>(worker: Worker, task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    function cleanup() {
      worker.removeEventListener('error', onError)
      worker.removeEventListener('messageerror', onError)
      signal?.removeEventListener('abort', onAbort)
    }
    function fail(error: unknown) {
      cleanup()
      reject(error)
    }
    function onError() {
      fail(new ModelWorkerError('채점 워커가 중단되었습니다.'))
    }
    function onAbort() {
      worker.terminate()
      fail(signal?.reason)
    }
    signal?.throwIfAborted()
    worker.addEventListener('error', onError)
    worker.addEventListener('messageerror', onError)
    signal?.addEventListener('abort', onAbort, { once: true })
    Promise.resolve().then(task).then(value => {
      cleanup()
      resolve(value)
    }, fail)
  })
}

export async function prepareModel(
  signal: AbortSignal,
  progress: (percent: number) => void,
  beforeDecode?: (signal: AbortSignal) => Promise<void>,
): Promise<GradingModel> {
  const { WebWorkerMLCEngine } = await import('@mlc-ai/web-llm')
  signal.throwIfAborted()
  const worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' })
  try {
    const engine = new WebWorkerMLCEngine(worker, {
      initProgressCallback({ progress: fraction }) {
        if (Number.isFinite(fraction)) {
          progress(Math.round(Math.min(1, Math.max(0, fraction)) * 100))
        }
      },
    })
    await workerTask(worker, () => engine.reload(modelId), signal)
    engine.setInitProgressCallback(undefined)
    return {
      async complete(request, gradingSignal) {
        const interrupt = () => engine.interruptGenerate()
        try {
          return await workerTask(worker, async () => {
            await engine.resetChat()
            gradingSignal.throwIfAborted()
            gradingSignal.addEventListener('abort', interrupt, { once: true })
            await beforeDecode?.(gradingSignal)
            gradingSignal.throwIfAborted()
            const chunks = await engine.chat.completions.create({ ...request, stream: true })
            let output = ''
            let finished = false
            for await (const chunk of chunks) {
              gradingSignal.throwIfAborted()
              const choice = chunk.choices[0]
              output += choice?.delta.content ?? ''
              if (choice?.finish_reason === 'stop') finished = true
              if (!choice?.finish_reason) await beforeDecode?.(gradingSignal)
              gradingSignal.throwIfAborted()
            }
            if (!finished || !output) {
              throw new Error('모델이 채점 결과를 끝까지 작성하지 못했습니다.')
            }
            return output
          })
        } catch (error) {
          if (error instanceof ModelWorkerError ||
              (error instanceof Error ? error.message : String(error)).includes('DeviceLost')) {
            worker.terminate()
            throw new ModelWorkerError('채점 모델이 중단되었습니다. 모델을 다시 준비해 주세요.')
          }
          throw error
        } finally {
          gradingSignal.removeEventListener('abort', interrupt)
        }
      },
    }
  } catch (error) {
    worker.terminate()
    throw error
  }
}
