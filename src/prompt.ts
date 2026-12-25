import type { Question } from './domain.ts'
import { questionId } from './draft.ts'

/** 모든 문항이 함께 쓰는 지시문. 답의 종류에 따라 하나를 고른다. */
export const instructions = {
  value: `You grade one short exam answer. Compare the student answer with the correct answer.
Reply {"isCorrect": true} only if the student answer has the same meaning as the correct answer. A different value, a different order, a missing part, an unrelated text or a blank answer is {"isCorrect": false}.`,
  explanation: `You grade one short exam answer. Accepted answers are separated by " / ".
Reply {"isCorrect": true} if the student answer has the same meaning as an accepted answer, even if it is worded differently. A different value, a different order, a missing part, an unrelated text or a blank answer is {"isCorrect": false}.`,
}

export type Prompt = {
  /** 답안지에서 이 답을 가리키는 이름. 답안을 자를 때 쓴다. */
  label: string
  /** 정답. 답안을 자를 때 쓴다. */
  answer: string
  /** 정해진 값을 쓰는 답이면 value, 말로 설명하는 답이면 explanation */
  answerType: keyof typeof instructions
  /** {text} 자리에 답안을 넣는다. */
  question: string
}

/** Question.rubric과 순서와 길이가 같다. */
export async function loadPrompts(question: Question): Promise<Prompt[]> {
  const { default: prompts } = await import('./prompts/2027-informatics-computer.json')
  return question.rubric.map((_, index) => (prompts as Record<string, Prompt>)[`${questionId(question)}-${index + 1}`])
}

export async function drawingPrompt(question: Question, criterion: number) {
  const { default: prompts } = await import('./prompts/2027-informatics-computer-drawing.json')
  const prompt = (prompts as Record<string, { question: string; promptVectors: string }>)[`${questionId(question)}-${criterion}`]
  const bytes = Uint8Array.from(atob(prompt.promptVectors), character => character.charCodeAt(0))
  return { question: prompt.question, promptVectors: new Float32Array(bytes.buffer) }
}
