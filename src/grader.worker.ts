import {
  AutoProcessor, DynamicCache, Qwen3_5ForConditionalGeneration, RawImage, Tensor,
  type ProgressInfo,
} from '@huggingface/transformers'
import type { GradingRequest, WorkerReply, WorkerRequest } from './grader.ts'
import { modelId, modelOptions } from './model-files.ts'

type Processor = Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>
type Cache = Record<string, Tensor>

const answerStart = '{"isCorrect":'
let processor: Processor
let model: Qwen3_5ForConditionalGeneration
/** 공개된 타입에는 없는 모델 설정 */
let config: { image_token_id: number; text_config: { vocab_size: number } }
/** 여러 기준이 함께 쓰는 예시는 한 번만 계산해 둔다. */
let examples: { text: string; ids: number[]; cache: Cache } | undefined

function send(reply: WorkerReply) {
  postMessage(reply)
}

async function load() {
  const progress_callback = (info: ProgressInfo) => {
    if (info.status === 'progress_total') send({ type: 'progress', percent: info.progress })
  }
  processor = await AutoProcessor.from_pretrained(modelId, { revision: modelOptions.revision })
  model = await Qwen3_5ForConditionalGeneration.from_pretrained(modelId, {
    ...modelOptions, progress_callback,
  }) as Qwen3_5ForConditionalGeneration
  config = model.config as unknown as typeof config
}

const encode = (text: string) => processor.tokenizer!.encode(text, { add_special_tokens: false })

function int64(values: number[], dims: number[]) {
  return new Tensor('int64', BigInt64Array.from(values, BigInt), dims)
}

/** ids 가운데 아직 계산하지 않은 뒷부분을 계산한다. */
async function run(ids: number[], past?: { ids: number[]; cache: Cache }, embeddings?: Map<number, Float32Array>,
  imageGrid?: Tensor) {
  const start = past?.ids.length ?? 0
  const length = ids.length - start
  const { inputs_embeds } = await model.sessions.embed_tokens.run({
    input_ids: int64(ids.slice(start), [1, length]).ort_tensor,
  })
  const size = inputs_embeds.dims[2]
  const values = Float32Array.from(inputs_embeds.data as Float32Array)
  for (const [position, replacement] of embeddings ?? []) values.set(replacement, (position - start) * size)
  const attention_mask = int64(ids.map(() => 1), [1, ids.length])
  const [positions] = model.get_rope_index(int64(ids, [1, ids.length]), imageGrid as Tensor,
    null as unknown as Tensor, attention_mask)
  const outputs = await model.forward({
    inputs_embeds: new Tensor('float32', values, [1, length, size]),
    attention_mask,
    position_ids: positions.slice(null, null, [start, ids.length]),
    past_key_values: past && new DynamicCache(past.cache),
    num_logits_to_keep: int64([1], []),
  }) as Record<string, Tensor>
  const { logits, ...states } = outputs
  // 모델이 내놓는 상태의 이름을 다음 입력의 이름으로 바꾼다.
  const cache = Object.fromEntries(Object.entries(states).map(([name, state]) =>
    [name.replace('present_', 'past_').replace(/^present\./u, 'past_key_values.'), state]))
  return { logits: logits.data as Float32Array, cache }
}

function dispose(cache: Cache) {
  for (const tensor of Object.values(cache)) tensor.dispose()
}

/** 모델이 true와 false 중 어느 쪽을 내는지 읽는다. */
function readAnswer(logits: Float32Array) {
  const [yes] = encode(' true')
  const [no] = encode(' false')
  const last = logits.subarray(-config.text_config.vocab_size)
  return last[yes] > last[no]
}

async function gradeText({ examples: messages, question }: Extract<GradingRequest, { kind: 'text' }>) {
  // 대화 틀이 예시와 질문을 한 번에 만들게 한 뒤, 마지막 질문 앞에서 나눈다.
  const prompt = processor.apply_chat_template([...messages, { role: 'user', content: question }], {
    add_generation_prompt: true,
  }) as string
  const split = messages.length ? prompt.lastIndexOf('<|im_start|>user') : 0
  const text = prompt.slice(0, split)
  if (examples?.text !== text) {
    if (examples) dispose(examples.cache)
    examples = undefined
    if (text) {
      const ids = encode(text)
      examples = { text, ids, cache: (await run(ids)).cache }
    }
  }
  const ids = [...examples?.ids ?? [], ...encode(prompt.slice(split) + answerStart)]
  const { logits, cache } = await run(ids, examples)
  dispose(cache)
  return readAnswer(logits)
}

async function gradeDrawing({ image, promptVectors, question }: Extract<GradingRequest, { kind: 'drawing' }>) {
  const { data, width, height } = image
  const inputs = await processor.image_processor!([new RawImage(data, width, height, 4).rgb()])
  const features = await model.encode_image(inputs) as Tensor
  const [imageLength, size] = features.dims
  const vectorCount = promptVectors.length / size
  const prompt = processor.apply_chat_template([{
    role: 'user', content: [{ type: 'image' }, { type: 'text', text: question }],
  }], { add_generation_prompt: true }) as string
  const imageToken = config.image_token_id
  const plain = encode(prompt + answerStart)
  const imageStart = plain.indexOf(imageToken)
  // 그림 자리와 학습한 프롬프트 자리를 비워 두고, 그 자리의 임베딩을 바꿔 넣는다.
  const ids = [
    ...plain.slice(0, imageStart),
    ...Array<number>(imageLength).fill(imageToken),
    plain[imageStart + 1],
    ...Array<number>(vectorCount).fill(plain[0]),
    ...plain.slice(imageStart + 2),
  ]
  const { logits, cache } = await run(ids, undefined, new Map([
    [imageStart, features.data as Float32Array],
    [imageStart + imageLength + 1, promptVectors],
  ]), inputs.image_grid_thw)
  dispose(cache)
  return readAnswer(logits)
}

addEventListener('message', async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'load') {
      await load()
      send({ type: 'ready' })
    } else {
      const { request } = data
      send({ type: 'graded', isCorrect: request.kind === 'text' ? await gradeText(request) : await gradeDrawing(request) })
    }
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
})
