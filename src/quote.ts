/**
 * 모델이 답안에 있는 구절만 인용하게 한다.
 * 모델이 낸 토큰을 하나씩 받아, 글에 그대로 있는 구절로 이어지는 토큰 가운데에서만 고른다.
 */

/** 식이나 수를 중간에서 끊지 않도록, 이어진 이 글자들 사이에서는 인용을 시작하거나 끝내지 않는다. */
const unbroken = /[\w+\-*/<>=]/u
const longestToken = 64

/** 토크나이저가 바이트마다 대신 쓰는 글자. 눈에 보이는 바이트는 그대로, 나머지는 256번부터 차례로 쓴다. */
const byteCharacters = (() => {
  let next = 256
  return Array.from({ length: 256 }, (_, byte) => {
    const visible = (byte > 32 && byte < 127) || (byte > 160 && byte !== 173)
    return String.fromCharCode(visible ? byte : next++)
  })
})()
const whitespace = new Set([' ', '\n', '\t', '\r'].map(character => byteCharacters[character.charCodeAt(0)]))

/** 끝에 있는 빈칸을 뺀 자리 */
function trimEnd(text: string, end: number, start = 0) {
  while (end > start && whitespace.has(text[end - 1])) end--
  return end
}

export class QuoteVocabulary {
  readonly ids: Map<string, number>
  /** 따옴표가 든 토큰과 그 따옴표 앞의 글자(끝의 빈칸 제외). 이 토큰이 나오면 인용이 끝난다. */
  readonly closing: { id: number; before: string }[]

  constructor(ids: Map<string, number>) {
    this.ids = ids
    this.closing = [...ids].filter(([token]) => token.includes('"'))
      .map(([token, id]) => ({ id, before: token.slice(0, trimEnd(token, token.indexOf('"'))) }))
  }
}

export class Quote {
  private readonly vocabulary: QuoteVocabulary
  private readonly bytes: Uint8Array
  /** 바이트마다 글자 하나로 바꾼 글 */
  private readonly source: string
  /** 지금까지 고른 구절이 글에서 시작하는 자리들 */
  private starts: number[]
  private length = 0
  text = ''

  constructor(vocabulary: QuoteVocabulary, source: string) {
    this.vocabulary = vocabulary
    this.bytes = new TextEncoder().encode(source)
    this.source = Array.from(this.bytes, byte => byteCharacters[byte]).join('')
    this.starts = Array.from(this.source, (_, index) => index)
      .filter(index => !whitespace.has(this.source[index]) && this.canBreak(index))
  }

  /** 이어질 수 있는 토큰 가운데 점수가 가장 높은 것을 고른다. 인용이 끝나면 undefined를 준다. */
  next(logits: Float32Array, canBeEmpty: boolean): number | undefined {
    let best: { id: number; token?: string; end?: [number, number] } | undefined
    const offer = (candidate: NonNullable<typeof best>) => {
      if (!best || logits[candidate.id] > logits[best.id]) best = candidate
    }
    for (const start of this.starts) {
      const from = start + this.length
      for (let to = from + 1; to <= Math.min(from + longestToken, this.source.length); to++) {
        if (this.source[to - 1] === '"') break
        const token = this.source.slice(from, to)
        const id = this.vocabulary.ids.get(token)
        if (id !== undefined) offer({ id, token })
      }
    }
    for (const { id, before } of this.vocabulary.closing) {
      const end = this.findEnd(before)
      if (end) offer({ id, end })
      else if (canBeEmpty && !this.length && !before) offer({ id })
    }
    if (!best?.token) {
      if (best?.end) this.text = new TextDecoder().decode(this.bytes.subarray(...best.end))
      return undefined
    }
    const { id, token } = best
    this.starts = this.starts.filter(start => this.source.startsWith(token, start + this.length))
    this.length += token.length
    return id
  }

  /** 글자나 식의 중간이 아니어서 인용을 시작하거나 끝낼 수 있는 자리인지 확인한다. */
  private canBreak(index: number) {
    if (index === 0 || index === this.source.length) return true
    const isInsideCharacter = (this.bytes[index] & 0xc0) === 0x80
    return !isInsideCharacter && !(unbroken.test(this.source[index - 1]) && unbroken.test(this.source[index]))
  }

  /** 지금까지의 구절에 이 글자들을 더해 끝낼 수 있는 자리를 찾는다. 끝의 빈칸은 뺀다. */
  private findEnd(before: string): [number, number] | undefined {
    for (const start of this.starts) {
      if (!this.source.startsWith(before, start + this.length)) continue
      const end = trimEnd(this.source, start + this.length + before.length, start)
      if (end > start && this.canBreak(end)) return [start, end]
    }
  }
}
