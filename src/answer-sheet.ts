import type { Answer } from './domain.ts'

export const papers = ['A', 'B'] as const

export function isBlank(answer: Answer | undefined) {
  return !answer?.text.trim() && !answer?.drawing
}
