import type { Question } from './domain.ts'

export type Prompt = {
  /** 답안지에서 이 답을 가리키는 이름. 답안을 자를 때 쓴다. */
  label: string
  /** 정답. 답안을 자를 때 쓴다. */
  answer: string
  /** 여러 부분점수가 함께 쓰는 지시문 */
  instruction: string
  /** {text} 자리에 답안을 넣는다. */
  question: string
}

/** Question.rubric과 순서와 길이가 같다. */
export async function loadPrompts(question: Question): Promise<Prompt[]> {
  const { default: prompts } = await import('./prompts/2027-information-computer.json')
  return question.rubric.map((_, index) =>
    (prompts as Record<string, Prompt>)[`${question.paper}-${question.number}-${index + 1}`])
}

export async function drawingPrompt(): Promise<{ question: string; promptVectors: Float32Array }> {
  const { default: { question, vectors } } = await import('./prompts/2027-information-computer-drawing.json')
  const bytes = Uint8Array.from(atob(vectors), character => character.charCodeAt(0))
  return { question, promptVectors: new Float32Array(bytes.buffer) }
}
