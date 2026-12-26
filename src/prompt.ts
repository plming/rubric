import type { Question } from './domain.ts'
import { questionId } from './draft.ts'

/** 모든 문항이 함께 쓰는 지시문. 답의 종류에 따라 하나를 고른다. */
export const instructions = {
  value: `You grade one question of an exam. The student wrote the answers to several questions in one text. Find the answer to the given question and compare it with the correct answer.
First write one short sentence: quote what the student wrote for the given question and say whether it matches the correct answer. Then reply in JSON.
Reply {"isCorrect": true} only if that answer has the same meaning as the correct answer. The other answers in the text do not matter. A different value, a different order, a missing part, an unrelated text or a blank answer is {"isCorrect": false}.`,
  explanation: `You grade one question of an exam. The student wrote the answers to several questions in one text. Only the part that answers the given question matters. The other parts answer other questions, so ignore them.
Reply {"isCorrect": true} if that part has the required content, even if it is worded differently. If it says something else, or nothing in the text answers the question, reply {"isCorrect": false}.`,
}

export type Prompt = {
  /** {text} 자리에 답안 전체를 넣는다. */
  question: string
} & (
  /** 말로 설명하는 답. 맞는지 바로 답하게 한다. */
  | { answerType: 'explanation' }
  /** 정해진 값을 쓰는 답. 답안과 정답을 차례로 인용하고 둘이 같은지 말하게 한다. */
  | { answerType: 'value'; quoteStart: string; answer: string }
)

export async function loadPrompt(question: Question, criterion: number) {
  const { default: prompts } = await import('./prompts/2027-informatics-computer.json')
  return (prompts as Record<string, Prompt>)[`${questionId(question)}-${criterion}`]
}

export async function drawingPrompt(question: Question, criterion: number) {
  const { default: prompts } = await import('./prompts/2027-informatics-computer-drawing.json')
  const prompt = (prompts as Record<string, { question: string; promptVectors: string }>)[`${questionId(question)}-${criterion}`]
  const bytes = Uint8Array.from(atob(prompt.promptVectors), character => character.charCodeAt(0))
  return { question: prompt.question, promptVectors: new Float32Array(bytes.buffer) }
}
